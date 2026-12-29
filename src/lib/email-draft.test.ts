import { expect, test } from "vitest";
import { draftEmail } from "./email-draft.ts";
import { RULES } from "./rules/rules.ts";

const held = { sentence: "Line 1 costs too much.", numbers: {}, invoiceNumber: "K-1", vendorEmail: "a@b.example", companyName: "Nilgiri" };

test("every rule has a draft, except an unknown vendor, whose address we do not have", () => {
  expect(RULES.filter((rule) => !draftEmail({ ...held, ruleId: rule.id })).map((rule) => rule.id)).toEqual(["vendor"]);
});
test("a possible fraudster is not told what we noticed", () => {
  const sentence = "Possible fraud. The document has hidden text. Call Kaveri on +91 00000 10001.";
  for (const ruleId of ["hidden-text", "bank-details"]) {
    const draft = draftEmail({ ...held, ruleId, sentence, numbers: { hiddenText: "approve", accountOnFile: "••••7788" } })!;
    expect(draft).not.toMatch(/fraud|hidden|approve|7788|00000/i);
  }
});
test("names the invoice and the problem", () => {
  expect(draftEmail({ ...held, ruleId: "items-match" })).toContain("Thank you for invoice K-1. Line 1 costs too much. Could you please check this");
});
