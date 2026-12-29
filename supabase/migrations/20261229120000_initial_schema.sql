-- Money is a whole number of the smallest unit (paise or cents) next to a currency code.
-- workspace_id is the visitor's private workspace. Null means shared sample history.

create table settings (
  version integer generated always as identity primary key,
  company_name text not null,
  company_state char(2) not null,
  tolerance_bps integer not null check (tolerance_bps between 0 and 10000),
  tolerance_cap_minor bigint not null check (tolerance_cap_minor >= 0), -- in INR paise
  rounding_minor integer not null check (rounding_minor >= 0),
  runs_per_visitor_per_day integer not null check (runs_per_visitor_per_day > 0),
  ai_calls_per_day integer not null check (ai_calls_per_day > 0),
  created_at timestamptz not null default now()
);

create table fx_rates (
  base char(3) not null,
  quote char(3) not null,
  rate_date date not null,
  rate numeric(18, 6) not null check (rate > 0),
  primary key (base, quote, rate_date)
);

create table vendors (
  id integer generated always as identity primary key,
  name text not null,
  name_key text not null unique,
  tax_id text not null unique,
  country char(2) not null,
  state char(2), -- GST state code, Indian vendors only
  phone text not null,
  email text not null,
  bank_account text not null,
  bank_code text not null,
  check ((country = 'IN') = (state is not null))
);

create table purchase_orders (
  id integer generated always as identity primary key,
  number text not null,
  number_key text not null unique,
  vendor_id integer not null references vendors,
  currency char(3) not null,
  value_minor bigint not null check (value_minor > 0), -- before tax
  status text not null check (status in ('open', 'closed')),
  recurring boolean not null default false,
  gst_rate_bps integer not null check (gst_rate_bps between 0 and 10000), -- 1800 = 18%
  start_date date not null,
  end_date date not null check (end_date >= start_date)
);
create index on purchase_orders (vendor_id, status);

create table po_lines (
  po_id integer not null references purchase_orders on delete cascade,
  line_no integer not null,
  description text not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor > 0),
  primary key (po_id, line_no)
);

create table runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid,
  is_sample boolean generated always as (workspace_id is null) stored,
  file_name text not null,
  file_hash text not null,
  file_path text,
  file_size integer not null default 0, -- bytes in storage
  page_count integer,
  hidden_text jsonb not null default '[]',
  status text not null default 'running' check (status in ('running', 'waiting', 'done', 'failed')),
  decision text check (decision in ('APPROVE', 'HOLD', 'REJECT')),
  sentence text,
  assigned_role text check (assigned_role in ('clerk', 'manager')),
  vendor_id integer references vendors,
  vendor_matched_by text check (vendor_matched_by in ('tax-id', 'name', 'person')),
  po_id integer references purchase_orders,
  po_matched_by text check (po_matched_by in ('reference', 'person')),
  attempt integer not null default 0,
  model text,
  input_tokens integer,
  output_tokens integer,
  ai_calls integer not null default 0,
  rules_version text,
  settings_version integer references settings,
  limits jsonb,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check ((status = 'waiting') = (assigned_role is not null))
);
create index on runs (workspace_id, created_at desc);
create index on runs (created_at);
create index on runs (file_hash);
create index on runs (vendor_id);
create index on runs (po_id);
create index on runs (settings_version);

create table run_stages (
  run_id uuid not null references runs on delete cascade,
  stage text not null check (stage in
    ('receive', 'inspect', 'read', 'validate', 'vendor', 'match', 'risk', 'decide', 'act')),
  attempt integer not null default 1,
  status text not null check (status in ('running', 'done', 'failed', 'skipped')),
  summary text not null default '',
  inputs jsonb,
  outputs jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (run_id, stage, attempt)
);

create table invoices (
  run_id uuid primary key references runs on delete cascade,
  fields jsonb not null, -- every field with its source text, page and unclear flag
  vendor_id integer references vendors,
  number text,
  number_key text, -- look-alike characters folded together, for duplicate checks
  invoice_date date,
  period_start date,
  period_end date,
  currency char(3),
  total_minor bigint,
  items_key text not null
);
create index on invoices (vendor_id, number_key);
create index on invoices (vendor_id, total_minor);

create table rule_results (
  run_id uuid not null references runs on delete cascade,
  attempt integer not null,
  position integer not null,
  rule_id text not null,
  name text not null,
  result text not null check (result in ('pass', 'note', 'accepted', 'skipped', 'hold', 'reject')),
  severity text not null check (severity in ('medium', 'high', 'critical')),
  numbers jsonb not null,
  evidence jsonb,
  sentence text not null,
  primary key (run_id, attempt, rule_id)
);

create table approvals (
  run_id uuid primary key references runs on delete cascade, -- a run can use the balance only once
  po_id integer not null references purchase_orders,
  workspace_id uuid,
  amount_minor bigint not null check (amount_minor > 0), -- before tax, in the PO currency
  created_at timestamptz not null default now()
);
create index on approvals (po_id, workspace_id);

-- How many units of each ordered item an approved invoice used up.
create table approval_lines (
  run_id uuid not null references approvals on delete cascade,
  po_id integer not null,
  line_no integer not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  primary key (run_id, po_id, line_no),
  foreign key (po_id, line_no) references po_lines
);
create index on approval_lines (po_id, line_no);

create table reviews (
  id bigint generated always as identity primary key,
  run_id uuid not null references runs on delete cascade,
  attempt integer not null,
  rule_id text not null,
  assigned_role text not null check (assigned_role in ('clerk', 'manager')),
  question text not null,
  numbers jsonb not null, -- what the person saw. An accepted exception covers only these
  answer text check (answer in ('accept', 'choose', 'decline')),
  reason text,
  answered_by text,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  check ((answer is null) = (answered_at is null)),
  check (answer is null or (length(trim(reason)) > 0 and answered_by is not null))
);
create index on reviews (run_id);
create unique index one_open_review_per_run on reviews (run_id) where answered_at is null;

create table audit_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references runs on delete cascade,
  at timestamptz not null default now(),
  actor text not null,
  action text not null,
  reason text not null
);
create index on audit_events (run_id, id);

-- The audit trail is append-only. Nobody may edit or delete it, not even the server.
create function protect_audit_events() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'The audit trail cannot be changed.';
end $$;
create trigger audit_events_no_change before update or delete on audit_events
  for each row execute function protect_audit_events();
create trigger audit_events_no_truncate before truncate on audit_events
  for each statement execute function protect_audit_events();

-- A private place for the uploaded PDFs. Only Supabase has the storage schema, the test database does not.
do $$
begin
  if exists (select from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('invoices', 'invoices', false, 4194304, array['application/pdf']);
  end if;
end $$;

-- Only the server reads and writes. The browser may follow the progress of a run and nothing else.
do $$
declare name text;
begin
  for name in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', name);
    execute format('revoke all on public.%I from anon, authenticated', name);
  end loop;
end $$;
revoke execute on function protect_audit_events() from public, anon, authenticated;

-- Column by column, so the inputs and outputs of a stage stay on the server.
grant select (run_id, stage, attempt, status, summary, started_at, finished_at) on run_stages to anon;
create policy "Anyone may follow stage progress" on run_stages for select to anon using (true);
alter publication supabase_realtime add table run_stages;
