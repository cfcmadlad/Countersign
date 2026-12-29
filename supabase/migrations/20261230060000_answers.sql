-- A clerk can also type in a detail that the AI could not read. "given" keeps what they chose or typed.
alter table reviews drop constraint reviews_answer_check;
alter table reviews add constraint reviews_answer_check check (answer in ('accept', 'choose', 'correct', 'decline'));
alter table reviews add column given jsonb;
