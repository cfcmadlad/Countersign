import type { InvoiceFacts } from "./facts.ts";
import type { FxRate } from "./money.ts";

export type Role = "clerk" | "manager";
export type Decision = "APPROVE" | "HOLD" | "REJECT";
export type Severity = "medium" | "high" | "critical";
export type Numbers = Record<string, string | number | boolean | null>;

export type Settings = {
  version: number;
  companyName: string;
  companyState: string;
  toleranceBps: number;
  toleranceCapMinor: number; // INR
  roundingMinor: number;
};

export type Vendor = {
  id: number;
  name: string;
  taxId: string;
  country: string;
  state: string | null;
  phone: string;
  bankAccount: string;
  bankCode: string;
};

export type PoLine = {
  lineNo: number;
  description: string;
  quantity: string;
  unitPriceMinor: number;
  approvedQuantity: string; // already billed by approved invoices
  gstRateBps?: number | null; // only when it differs from the rate of the order
};

export type PurchaseOrder = {
  id: number;
  number: string;
  vendorId: number;
  currency: string;
  valueMinor: number;
  status: "open" | "closed";
  recurring: boolean;
  startDate: string;
  endDate: string;
  gstRateBps: number; // 1800 = 18%, and 0 for foreign vendors
  lines: PoLine[];
  approvedMinor: number; // already used by approved invoices
  approvedOutsideLinesMinor?: number; // the part of it for lines that are not on the order, which a person accepted
};

/** An invoice from the same vendor that was handled before this one. */
export type EarlierInvoice = {
  runId: string;
  decision: "APPROVE" | "HOLD";
  number: string | null;
  date: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  currency: string | null;
  total: number | null;
  itemsKey: string;
  poId: number | null;
};

/** Text in the file that a person looking at the page would miss. */
export type HiddenText = { text: string; reason: "invisible" | "tiny" | "off-page" };

/** A person's "yes, go ahead", valid only while the numbers they saw stay the same. */
export type AcceptedException = { ruleId: string; numbers: Numbers };

export type RuleInput = {
  invoice: InvoiceFacts;
  hiddenText: HiddenText[];
  today: string;
  settings: Settings;
  rates: FxRate[];
  vendor: Vendor | null;
  vendorMatchedBy: "tax-id" | "name" | "person" | null;
  po: PurchaseOrder | null;
  poMatchedBy: "reference" | "person" | null;
  openPos: PurchaseOrder[]; // of this vendor
  earlier: EarlierInvoice[];
  accepted: AcceptedException[];
};

export type Finding = {
  result: "pass" | "note" | "accepted" | "skipped" | "hold" | "reject";
  /** Who answers, when it is not the rule's usual owner. */
  owner?: Role;
  sentence: string;
  numbers?: Numbers;
  evidence?: unknown;
};

export type Rule = {
  id: string;
  name: string;
  severity: Severity;
  owner: Role;
  /** Whether a person may accept a hold. Missing facts cannot be accepted, only supplied. */
  canAccept: boolean;
  check: (input: RuleInput) => Finding;
};

export type RuleResult = {
  ruleId: string;
  name: string;
  severity: Severity;
  owner: Role;
  result: Finding["result"];
  sentence: string;
  numbers: Numbers;
  evidence: unknown;
};

export type Outcome = {
  decision: Decision;
  sentence: string;
  results: RuleResult[];
  /** The one question to ask a person now. */
  question: RuleResult | null;
};
