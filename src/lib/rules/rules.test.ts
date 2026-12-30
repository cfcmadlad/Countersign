import { describe, expect, test } from "vitest";
import type { InvoiceFacts, InvoiceLine } from "./facts.ts";
import { RULES } from "./rules.ts";
import { base, foreign, invoice, po, rule, vendor, withInvoice } from "./test-invoice.ts";
import type { PurchaseOrder, RuleInput } from "./types.ts";

// What each rule says in each situation: result, who answers, the sentence and the numbers. The numbers
// matter as much as the result, because an accepted exception is valid only for exactly those numbers.
const say = (input: RuleInput, id: string) => {
  const r = rule(input, id);
  return `${r.result}, ${r.owner}: ${r.sentence} ${JSON.stringify(r.numbers)}`;
};
const line = (changes: Partial<InvoiceLine> = {}): InvoiceLine => ({ ...invoice.lines[0]!, ...changes });
const withLines = (...lines: InvoiceLine[]) => withInvoice({ lines });
const noTax = { cgst: null, sgst: null, igst: null };

test("who answers each rule, and which holds a person may accept", () => {
  expect(RULES.map((r) => `${r.id}: ${r.severity}, ${r.owner}, ${r.canAccept ? "can be accepted" : "must be supplied"}`)).toMatchInlineSnapshot(`
    [
      "hidden-text: critical, manager, can be accepted",
      "bank-details: critical, manager, can be accepted",
      "vendor: high, clerk, must be supplied",
      "required-fields: high, clerk, must be supplied",
      "duplicate: high, clerk, can be accepted",
      "po-found: high, clerk, must be supplied",
      "unclear-fields: medium, clerk, can be accepted",
      "dates: medium, clerk, can be accepted",
      "line-arithmetic: medium, clerk, can be accepted",
      "total-arithmetic: medium, clerk, can be accepted",
      "gstin: medium, clerk, can be accepted",
      "gst-charged: medium, clerk, can be accepted",
      "po-open: medium, manager, can be accepted",
      "po-balance: medium, manager, can be accepted",
      "items-match: medium, clerk, can be accepted",
      "currency: medium, manager, can be accepted",
    ]
  `);
});

describe("details", () => {
  test("required", () => {
    expect(say(withInvoice({ number: null, total: null }), "required-fields")).toMatchInlineSnapshot(`"hold, clerk: Missing or not readable: invoice number, total. {"missing":"invoice number, total"}"`);
    expect(say(withInvoice({ taxable: 0 }), "required-fields")).toMatchInlineSnapshot(`"hold, clerk: The invoice amount is not above zero. It may be a credit note. {"taxable":0,"total":11800000}"`);
  });
  test("unclear", () => expect(say(withInvoice({ unclear: ["total", "currency"] }), "unclear-fields")).toMatchInlineSnapshot(`"hold, clerk: Not clearly readable: total, currency. {"unclear":"total, currency"}"`));
  test("dates", () => {
    expect(say(base, "dates")).toMatchInlineSnapshot(`"pass, clerk: Invoice date 2026-12-10 is valid. {"invoiceDate":"2026-12-10","today":"2026-12-29"}"`);
    expect(say(withInvoice({ date: null }), "dates")).toMatchInlineSnapshot(`"skipped, clerk: Not checked: no readable invoice date. {}"`);
    expect(say(withInvoice({ date: "2027-01-01" }), "dates")).toMatchInlineSnapshot(`"hold, clerk: Invoice date 2027-01-01 is in the future. {"invoiceDate":"2027-01-01","today":"2026-12-29"}"`);
    expect(say(withInvoice({ periodStart: "2026-12-02", periodEnd: "2026-12-01" }), "dates")).toMatchInlineSnapshot(`"hold, clerk: The service period ends before it starts. {"periodStart":"2026-12-02","periodEnd":"2026-12-01"}"`);
    for (const [periodStart, periodEnd] of [["2026-12-01", "2026-12-01"], ["2026-12-01", "2026-12-31"], ["2026-12-01", null], [null, "2026-12-01"]] as const) {
      expect(rule(withInvoice({ periodStart, periodEnd }), "dates").result).toBe("pass");
    }
  });
});

describe("arithmetic", () => {
  test("lines", () => {
    expect(say(base, "line-arithmetic")).toMatchInlineSnapshot(`"pass, clerk: Lines total ₹1,00,000, the value before tax. {"sumOfLines":10000000,"taxable":10000000}"`);
    expect(say(withInvoice({ taxable: null }), "line-arithmetic")).toMatchInlineSnapshot(`"skipped, clerk: Not checked: no currency or value before tax. {}"`);
    expect(say(withLines(line({ amount: null }), line({ quantity: "90" })), "line-arithmetic")).toMatchInlineSnapshot(`"hold, clerk: Line 1 has no readable amount. Line 2 does not add up: 90 × 1000 = ₹90,000. The invoice says ₹1,00,000. {"sumOfLines":10000000,"taxable":10000000,"problems":"Line 1 has no readable amount. Line 2 does not add up: 90 × 1000 = ₹90,000. The invoice says ₹1,00,000."}"`);
    expect(say(withInvoice({ taxable: 100001_00 }), "line-arithmetic")).toMatch(/^pass/); // ₹1 off
    expect(say(withInvoice({ taxable: 100001_01 }), "line-arithmetic")).toMatchInlineSnapshot(`"hold, clerk: Lines total ₹1,00,000, value before tax is ₹1,00,001.01. {"sumOfLines":10000000,"taxable":10000101,"problems":"Lines total ₹1,00,000, value before tax is ₹1,00,001.01."}"`);
    expect(rule(withInvoice({ taxable: 100001_00, lines: [line({ amount: 100001_00 })] }), "line-arithmetic").result).toBe("pass");
    expect(rule(withLines(line({ quantity: null })), "line-arithmetic").result).toBe("pass");
  });
  test("total", () => {
    expect(say(base, "total-arithmetic")).toMatchInlineSnapshot(`"pass, clerk: Value before tax and tax add up to the total, ₹1,18,000. {"taxable":10000000,"tax":1800000,"expected":11800000,"total":11800000}"`);
    expect(say(withInvoice({ total: null }), "total-arithmetic")).toMatchInlineSnapshot(`"skipped, clerk: Not checked: an amount or the currency is missing. {}"`);
    expect(rule(withInvoice({ taxable: null }), "total-arithmetic").result).toBe("skipped");
    expect(say(withInvoice({ ...noTax, igst: 18000_00, otherTax: 7_00 }), "total-arithmetic")).toMatchInlineSnapshot(`"hold, clerk: ₹1,00,000 + ₹18,007 tax = ₹1,18,007. The invoice total is ₹1,18,000. {"taxable":10000000,"tax":1800700,"expected":11800700,"total":11800000}"`);
  });
});

describe("vendor", () => {
  test("known", () => {
    expect(say(base, "vendor")).toMatchInlineSnapshot(`"pass, clerk: Tax ID belongs to Test Castings. {"taxId":"29AAKCK4821M1Z0"}"`);
    expect(say({ ...base, vendor: null }, "vendor")).toMatchInlineSnapshot(`"hold, clerk: Test Castings is not an approved vendor. {"vendorName":"Test Castings","taxId":"29AAKCK4821M1Z0"}"`);
    expect(say(withInvoice({ vendorName: null }, { vendor: null }), "vendor")).toContain("This company is not an approved vendor");
    expect(say({ ...base, vendorMatchedBy: "person" }, "vendor")).toMatchInlineSnapshot(`"note, clerk: A person chose Test Castings. {"taxIdOnInvoice":"29AAKCK4821M1Z0","taxIdOnFile":"29AAKCK4821M1Z0"}"`);
    expect(say(withInvoice({ vendorTaxId: "X" }, { vendorMatchedBy: "name" }), "vendor")).toMatchInlineSnapshot(`"hold, clerk: Name matches Test Castings. Tax ID X is not the one on file (29AAKCK4821M1Z0). {"taxIdOnInvoice":"X","taxIdOnFile":"29AAKCK4821M1Z0"}"`);
    expect(say(withInvoice({ vendorTaxId: null }, { vendorMatchedBy: "name" }), "vendor")).toMatchInlineSnapshot(`"note, clerk: Test Castings, found by name. No tax ID on the invoice. {"taxIdOnFile":"29AAKCK4821M1Z0"}"`);
    expect(rule({ ...base, vendorMatchedBy: "name" }, "vendor").result).toBe("note");
  });
  test("GST number", () => {
    expect(say(base, "gstin")).toMatchInlineSnapshot(`"pass, clerk: GSTIN 29AAKCK4821M1Z0 is valid: format and check digit are correct. {"gstin":"29AAKCK4821M1Z0"}"`);
    expect(say(withInvoice({ vendorTaxId: null }), "gstin")).toMatchInlineSnapshot(`"hold, clerk: No readable GSTIN on the invoice. {}"`);
    expect(say(withInvoice({ vendorTaxId: "29ABC" }), "gstin")).toMatchInlineSnapshot(`"hold, clerk: GSTIN 29ABC is not valid: the format is wrong. {"gstin":"29ABC"}"`);
    expect(say(withInvoice({ vendorTaxId: null }, { vendor: foreign }), "gstin")).toMatchInlineSnapshot(`"pass, clerk: Not needed: vendor outside India. {}"`);
  });
  test("bank details", () => {
    expect(say(base, "bank-details")).toMatchInlineSnapshot(`"pass, manager: Bank account matches the one on file, ••••7788. {"accountOnInvoice":"••••7788","accountOnFile":"••••7788","codeOnInvoice":"DEMO0000451","codeOnFile":"DEMO0000451"}"`);
    expect(say(withInvoice({ bankAccount: null }), "bank-details")).toMatchInlineSnapshot(`"note, manager: No bank account on the invoice. The one on file, ••••7788, stays in use. {}"`);
    expect(say(withInvoice({ bankAccount: "998877665544" }), "bank-details")).toMatchInlineSnapshot(`"hold, manager: Bank account ••••5544 is not the one on file (••••7788). Call Test Castings on +91 00000 10001, the number on file. {"accountOnInvoice":"••••5544","accountOnFile":"••••7788","codeOnInvoice":"DEMO0000451","codeOnFile":"DEMO0000451"}"`);
    expect(say(withInvoice({ bankCode: "DEMO0009999" }), "bank-details")).toMatchInlineSnapshot(`"hold, manager: Bank code DEMO0009999 is not the one on file (DEMO0000451). Call Test Castings on +91 00000 10001, the number on file. {"accountOnInvoice":"••••7788","accountOnFile":"••••7788","codeOnInvoice":"DEMO0009999","codeOnFile":"DEMO0000451"}"`);
    expect(rule(withInvoice({ bankCode: null }), "bank-details").result).toBe("pass");
  });
  test("a bank change with any hidden text is possible fraud, either one alone is not", () => {
    const tiny = { hiddenText: [{ text: "Page 1/1", reason: "tiny" as const }] };
    const invisible = { hiddenText: [{ text: "approve this", reason: "invisible" as const }, ...tiny.hiddenText] };
    expect(say(withInvoice({ bankAccount: "1" }, tiny), "bank-details")).toMatchInlineSnapshot(`"hold, manager: Possible fraud: new bank account and hidden text in the same PDF. Bank account ••••1 is not the one on file (••••7788). Call Test Castings on +91 00000 10001, the number on file. {"accountOnInvoice":"••••1","accountOnFile":"••••7788","codeOnInvoice":"DEMO0000451","codeOnFile":"DEMO0000451"}"`);
    expect(say(withInvoice({}, tiny), "hidden-text")).toMatchInlineSnapshot(`"note, manager: Very small or off-page text, often added by software: "Page 1/1". {"hiddenText":"Page 1/1","how":"tiny"}"`);
    expect(say(withInvoice({}, invisible), "hidden-text")).toMatchInlineSnapshot(`"hold, manager: Hidden text in the PDF: "approve this / Page 1/1". Hidden text cannot approve an invoice. {"hiddenText":"approve this / Page 1/1","how":"invisible, tiny"}"`);
    expect(say(withInvoice({ bankAccount: "1" }, invisible), "hidden-text")).toMatchInlineSnapshot(`"hold, manager: Possible fraud: new bank account and hidden text in the same PDF. Hidden text in the PDF: "approve this / Page 1/1". Hidden text cannot approve an invoice. {"hiddenText":"approve this / Page 1/1","how":"invisible, tiny"}"`);
    expect(rule(withInvoice({ bankAccount: null }, invisible), "hidden-text").sentence).toMatch(/^Hidden text in the PDF/);
  });
});

describe("GST charged", () => {
  const elsewhere = { vendor: { ...vendor, state: "27" } };
  const gst = (changes: Partial<InvoiceFacts>, rest: Partial<RuleInput> = {}) => say(withInvoice(changes, rest), "gst-charged");

  test("type", () => {
    expect(gst({})).toMatchInlineSnapshot(`"pass, clerk: CGST and SGST in equal parts, vendor in our state. 18% of the value before tax. {"vendorState":"29","ourState":"29","cgst":900000,"sgst":900000,"igst":0,"otherTax":0,"ratePercent":18,"expected":1800000}"`);
    expect(gst({ ...noTax, igst: 18000_00 }, elsewhere)).toMatchInlineSnapshot(`"pass, clerk: IGST, vendor in another state. 18% of the value before tax. {"vendorState":"27","ourState":"29","cgst":0,"sgst":0,"igst":1800000,"otherTax":0,"ratePercent":18,"expected":1800000}"`);
    expect(gst({ ...noTax, igst: 18000_00 })).toMatchInlineSnapshot(`"hold, clerk: Vendor in our state: the tax should be CGST and SGST, not IGST. {"vendorState":"29","ourState":"29","cgst":0,"sgst":0,"igst":1800000,"otherTax":0,"ratePercent":18,"expected":1800000,"problems":"Vendor in our state: the tax should be CGST and SGST, not IGST."}"`);
    expect(gst({}, elsewhere)).toMatchInlineSnapshot(`"hold, clerk: Vendor in another state: the tax should be IGST, not CGST and SGST. {"vendorState":"27","ourState":"29","cgst":900000,"sgst":900000,"igst":0,"otherTax":0,"ratePercent":18,"expected":1800000,"problems":"Vendor in another state: the tax should be IGST, not CGST and SGST."}"`);
    expect(gst({ ...noTax, cgst: 1 }, elsewhere)).toContain("should be IGST");
    expect(gst({ ...noTax, sgst: 1 }, elsewhere)).toContain("should be IGST");
    expect(gst({ cgst: 9000_50, sgst: 8999_50 })).toMatch(/^pass/); // ₹1 apart
    expect(gst({ cgst: 9000_51, sgst: 8999_50 })).toMatchInlineSnapshot(`"hold, clerk: CGST and SGST should be equal. CGST is ₹9,000.51, SGST is ₹8,999.50. {"vendorState":"29","ourState":"29","cgst":900051,"sgst":899950,"igst":0,"otherTax":0,"ratePercent":18,"expected":1800000,"problems":"CGST and SGST should be equal. CGST is ₹9,000.51, SGST is ₹8,999.50."}"`);
  });
  test("share of the value, exactly at the allowance and one paisa over", () => {
    expect(gst({ cgst: 9000_50, sgst: 9000_50 })).toMatch(/^pass/);
    expect(gst({ cgst: 9000_51, sgst: 9000_50 })).toMatchInlineSnapshot(`"hold, manager: GST is ₹18,001.01. 18% of ₹1,00,000 is ₹18,000. {"vendorState":"29","ourState":"29","cgst":900051,"sgst":900050,"igst":0,"otherTax":0,"ratePercent":18,"expected":1800000,"problems":"GST is ₹18,001.01. 18% of ₹1,00,000 is ₹18,000."}"`);
    expect(gst({ cgst: 8999_50, sgst: 8999_49 })).toMatch(/^hold, manager/); // too little
  });
  test("none", () => {
    expect(gst(noTax)).toMatchInlineSnapshot(`"hold, clerk: Indian vendor charged no GST. {"vendorState":"29","ourState":"29","cgst":0,"sgst":0,"igst":0,"otherTax":0,"ratePercent":18,"expected":1800000,"problems":"Indian vendor charged no GST."}"`);
    expect(gst(noTax, { po: { ...po, gstRateBps: 0 } })).toMatchInlineSnapshot(`"pass, clerk: No GST charged, as on the order. {"vendorState":"29","ourState":"29","cgst":0,"sgst":0,"igst":0,"otherTax":0,"ratePercent":0,"expected":0}"`);
    expect(gst(noTax, { po: null })).toMatch(/^hold, clerk/);
  });
  test("foreign vendor, other tax and several problems at once", () => {
    const abroad = { vendor: foreign, po: { ...po, vendorId: 2, gstRateBps: 0 } };
    expect(gst(noTax, abroad)).toMatchInlineSnapshot(`"note, clerk: Foreign vendor, so no GST on the invoice. Import tax is accounted for separately. {"vendorState":null,"ourState":"29","cgst":0,"sgst":0,"igst":0,"otherTax":0,"ratePercent":0,"expected":0}"`);
    expect(gst({}, abroad)).toMatchInlineSnapshot(`"hold, manager: Foreign vendor charged Indian GST of ₹18,000. GST is ₹18,000. 0% of ₹1,00,000 is ₹0. {"vendorState":null,"ourState":"29","cgst":900000,"sgst":900000,"igst":0,"otherTax":0,"ratePercent":0,"expected":0,"problems":"Foreign vendor charged Indian GST of ₹18,000. GST is ₹18,000. 0% of ₹1,00,000 is ₹0."}"`);
    expect(gst({}, { vendor: foreign, po: null })).toMatch(/^hold, clerk/);
    expect(gst({ otherTax: 1 })).toMatchInlineSnapshot(`"hold, manager: Other tax of ₹0.01 is not on the order. {"vendorState":"29","ourState":"29","cgst":900000,"sgst":900000,"igst":0,"otherTax":1,"ratePercent":18,"expected":1800000,"problems":"Other tax of ₹0.01 is not on the order."}"`);
    expect(gst({ ...noTax, igst: 50000_00, otherTax: 5 })).toMatchInlineSnapshot(`"hold, manager: Vendor in our state: the tax should be CGST and SGST, not IGST. GST is ₹50,000. 18% of ₹1,00,000 is ₹18,000. Other tax of ₹0.05 is not on the order. {"vendorState":"29","ourState":"29","cgst":0,"sgst":0,"igst":5000000,"otherTax":5,"ratePercent":18,"expected":1800000,"problems":"Vendor in our state: the tax should be CGST and SGST, not IGST. GST is ₹50,000. 18% of ₹1,00,000 is ₹18,000. Other tax of ₹0.05 is not on the order."}"`);
  });
  test("before the order is known, only the type is checked", () => {
    expect(gst({}, { po: null })).toMatchInlineSnapshot(`"pass, clerk: CGST and SGST in equal parts, vendor in our state. {"vendorState":"29","ourState":"29","cgst":900000,"sgst":900000,"igst":0,"otherTax":0,"ratePercent":null,"expected":null}"`);
    expect(gst({ taxable: null })).toMatchInlineSnapshot(`"skipped, clerk: Not checked: no vendor, currency or value before tax. {}"`);
  });
});

describe("order", () => {
  test("found, open", () => {
    expect(say(base, "po-found")).toMatchInlineSnapshot(`"pass, clerk: PO-1 is on the invoice. {"po":"PO-1"}"`);
    expect(say({ ...base, poMatchedBy: "person" }, "po-found")).toMatchInlineSnapshot(`"note, clerk: A person chose PO-1. {"po":"PO-1","poOnInvoice":"PO-1"}"`);
    expect(say({ ...base, po: null }, "po-found")).toMatchInlineSnapshot(`"hold, clerk: Order PO-1 does not exist. Test Castings has 1 open order that could match. {"poOnInvoice":"PO-1","candidates":"PO-1"}"`);
    expect(say(withInvoice({ poReference: null }, { po: null, openPos: [] }), "po-found")).toMatchInlineSnapshot(`"hold, clerk: No PO number. Test Castings has no open orders. {"poOnInvoice":null,"candidates":""}"`);
    expect(say(withInvoice({ poReference: null }, { po: null, openPos: [po, { ...po, number: "PO-2" }] }), "po-found")).toMatchInlineSnapshot(`"hold, clerk: No PO number. Test Castings has 2 open orders that could match. {"poOnInvoice":null,"candidates":"PO-1, PO-2"}"`);
    expect(say(base, "po-open")).toMatchInlineSnapshot(`"pass, manager: PO-1 is open. {"po":"PO-1","status":"open"}"`);
  });
  test("currency", () => {
    expect(say(base, "currency")).toMatchInlineSnapshot(`"pass, manager: Invoice and PO-1 are in INR. {"invoice":"INR","po":"INR"}"`);
    expect(say(withInvoice({ currency: "USD" }), "currency")).toMatchInlineSnapshot(`"hold, manager: Invoice in USD, PO-1 in INR. $100,000 is about ₹90,00,000 at the rate of 2026-12-01 (1 USD = 90 INR). {"invoice":"USD","po":"INR","taxable":10000000,"converted":900000000,"rate":"90.00","rateDate":"2026-12-01"}"`);
    expect(say(withInvoice({ currency: "EUR" }), "currency")).toMatchInlineSnapshot(`"hold, manager: Invoice in EUR, PO-1 in INR. No exchange rate on file. {"invoice":"EUR","po":"INR","taxable":10000000,"converted":null,"rate":null,"rateDate":null}"`);
    expect(rule(withInvoice({ taxable: null }), "currency").result).toBe("skipped");
  });
  test("balance", () => {
    const usd: PurchaseOrder = { ...po, vendorId: 2, currency: "USD" };
    expect(say(base, "po-balance")).toMatchInlineSnapshot(`"pass, manager: ₹1,00,000 of ₹10,00,000 billed on PO-1. {"po":"PO-1","currency":"INR","alreadyApproved":0,"thisInvoice":10000000,"newTotal":10000000,"poValue":100000000,"allowedExtra":500000,"extraOverPrices":0,"limit":100500000,"capRate":null,"capRateDate":null}"`);
    expect(say(withInvoice({ currency: "USD" }, { vendor: foreign, po: usd }), "po-balance")).toMatchInlineSnapshot(`"pass, manager: $100,000 of $1,000,000 billed on PO-1. {"po":"PO-1","currency":"USD","alreadyApproved":0,"thisInvoice":10000000,"newTotal":10000000,"poValue":100000000,"allowedExtra":5556,"extraOverPrices":0,"limit":100005556,"capRate":"90.00","capRateDate":"2026-12-01"}"`);
    expect(say(withInvoice({ currency: "USD" }, { vendor: foreign, po: usd, rates: [] }), "po-balance")).toMatchInlineSnapshot(`"skipped, manager: Not checked: no exchange rate for USD. {}"`);
    expect(say(withInvoice({ taxable: 1005000_00 }, { po: { ...po, approvedMinor: 1 } }), "po-balance")).toMatch(/^hold, manager: PO-1 would reach ₹10,05,000.01\. Order value ₹10,00,000, limit ₹10,05,000\./);
    expect(say(withInvoice({ taxable: 1005000_01 }), "po-balance")).toMatch(/^hold, manager: PO-1 would reach ₹10,05,000.01\. Order value ₹10,00,000, limit ₹10,05,000\./);
    for (const taxable of [null, 0, -1]) expect(rule(withInvoice({ taxable }), "po-balance").result).toBe("skipped");
  });
});

describe("items match the order", () => {
  const two: PurchaseOrder = { ...po, lines: [...po.lines, { lineNo: 2, description: "Motor end shield", quantity: "2.5", unitPriceMinor: 900_00, approvedQuantity: "0" }] };
  const items = (...lines: InvoiceLine[]) => say({ ...withLines(...lines), po: two }, "items-match");

  test("price at the 2% tolerance and just above", () => {
    expect(items(line())).toMatchInlineSnapshot(`"pass, clerk: All items are on PO-1, within the ordered price and quantity. {"po":"PO-1","linesCompared":1,"priceTolerancePercent":2}"`);
    expect(items(line({ unitPrice: "1020" }))).toMatch(/^pass/);
    expect(items(line({ unitPrice: "1020.001" }))).toMatchInlineSnapshot(`"hold, manager: Line 1, "Bearing housing": ₹1,020 each, ordered at ₹1,000. {"po":"PO-1","linesCompared":1,"priceTolerancePercent":2,"problems":"Line 1, \\"Bearing housing\\": ₹1,020 each, ordered at ₹1,000."}"`);
  });
  test("quantity at the ordered amount and above, also when split over lines", () => {
    expect(items(line({ quantity: "1000" }))).toMatch(/^pass/);
    expect(items(line({ quantity: "1000.001" }))).toMatchInlineSnapshot(`"hold, manager: 1000.001 of "Bearing housing" billed, 1000 ordered. {"po":"PO-1","linesCompared":1,"priceTolerancePercent":2,"problems":"1000.001 of \\"Bearing housing\\" billed, 1000 ordered."}"`);
    expect(items(line({ quantity: "500" }), line({ quantity: "501" }))).toMatchInlineSnapshot(`"hold, manager: 1001 of "Bearing housing" billed, 1000 ordered. {"po":"PO-1","linesCompared":2,"priceTolerancePercent":2,"problems":"1001 of \\"Bearing housing\\" billed, 1000 ordered."}"`);
    expect(items(line({ description: "Motor end shield", unitPrice: "900", quantity: "2.5", amount: 2250_00 }))).toMatch(/^pass/);
  });
  test("money without an ordered price is for the manager, the rest for a clerk", () => {
    expect(items()).toMatchInlineSnapshot(`"hold, manager: The invoice lists no items to compare with PO-1. {"po":"PO-1","problems":"The invoice lists no items to compare with PO-1."}"`);
    expect(items(line({ description: "Gift hampers" }))).toMatchInlineSnapshot(`"hold, manager: Line 1, "Gift hampers": not on PO-1. {"po":"PO-1","linesCompared":1,"priceTolerancePercent":2,"problems":"Line 1, \\"Gift hampers\\": not on PO-1."}"`);
    expect(items(line({ description: "" }))).toContain("not on PO-1");
    expect(items(line({ quantity: null }))).toMatchInlineSnapshot(`"hold, manager: Line 1, "Bearing housing": no readable quantity or amount. {"po":"PO-1","linesCompared":1,"priceTolerancePercent":2,"problems":"Line 1, \\"Bearing housing\\": no readable quantity or amount."}"`);
    expect(items(line({ unitPrice: null }))).toMatch(/^pass/); // the amount is compared instead
    expect(items(line({ amount: null }))).toMatch(/^hold, clerk: .*no readable quantity or amount/);
    expect(items(line({ quantity: "0" }))).toMatchInlineSnapshot(`"hold, clerk: Line 1, "Bearing housing": may be a credit or a discount, not a charge. {"po":"PO-1","linesCompared":1,"priceTolerancePercent":2,"problems":"Line 1, \\"Bearing housing\\": may be a credit or a discount, not a charge."}"`);
    expect(items(line({ unitPrice: "0" }))).toContain("credit");
    expect(items(line({ unitPrice: "-5" }))).toContain("credit");
    expect(items(line({ amount: 0 }))).toContain("credit");
  });
  test("a credit line cannot hide a quantity that is too high", () =>
    expect(items(line({ quantity: "1200" }), line({ quantity: "-300" }))).toContain('1200 of "Bearing housing" billed'));
  test("all problems are named at once, and one manager problem sends them to the manager", () =>
    expect(items(line({ description: "Gift hampers" }), line({ unitPrice: "5000" }))).toMatchInlineSnapshot(`"hold, manager: Line 1, "Gift hampers": not on PO-1. Line 2, "Bearing housing": ₹5,000 each, ordered at ₹1,000. {"po":"PO-1","linesCompared":2,"priceTolerancePercent":2,"problems":"Line 1, \\"Gift hampers\\": not on PO-1. Line 2, \\"Bearing housing\\": ₹5,000 each, ordered at ₹1,000."}"`));
  test("another currency is compared at the stored rate", () => {
    const inDollars = (unitPrice: string, rates = base.rates) => say(withInvoice({ currency: "USD", lines: [line({ unitPrice, amount: Number(unitPrice) * 100_00 })] }, { rates }), "items-match");
    // ₹1,000 plus 2% is ₹1,020, which is $11.3333... at ₹90.
    expect(inDollars("11.33")).toMatch(/^pass/);
    expect(inDollars("11.34")).toMatchInlineSnapshot(`"hold, manager: Line 1, "Bearing housing": $11.34 each, ordered at ₹1,000. {"po":"PO-1","linesCompared":1,"priceTolerancePercent":2,"problems":"Line 1, \\"Bearing housing\\": $11.34 each, ordered at ₹1,000."}"`);
    expect(inDollars("1", [])).toMatchInlineSnapshot(`"hold, manager: Line 1, "Bearing housing": priced in USD, no exchange rate on file to compare it with the order. {"po":"PO-1","linesCompared":1,"priceTolerancePercent":2,"problems":"Line 1, \\"Bearing housing\\": priced in USD, no exchange rate on file to compare it with the order."}"`);
  });
  test("the comparison is kept as evidence", () => {
    const { evidence } = rule(withLines(line(), line({ description: "Gift hampers" })), "items-match");
    expect(evidence).toEqual([{ billed: line(), ordered: po.lines[0] }, { billed: line({ description: "Gift hampers" }), ordered: null }]);
  });
  test("unknown order or currency", () => {
    expect(rule({ ...base, po: null }, "items-match").result).toBe("skipped");
    expect(rule(withInvoice({ currency: null }), "items-match").result).toBe("skipped");
  });
});

test("without a known vendor, every rule that needs one is skipped", () => {
  const input = { ...base, vendor: null };
  for (const id of ["gstin", "gst-charged", "bank-details", "duplicate", "po-found", "po-open", "items-match", "currency", "po-balance"]) {
    expect(rule(input, id).result).toBe("skipped");
  }
});
