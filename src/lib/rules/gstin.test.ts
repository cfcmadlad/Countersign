import { expect, test } from "vitest";
import { gstinCheckDigit, gstinProblem } from "./gstin.ts";

test("matches the published example GSTIN 27AAPFU0939F1ZV", () => {
  expect(gstinCheckDigit("27AAPFU0939F1Z")).toBe("V");
  expect(gstinProblem("27AAPFU0939F1ZV")).toBeNull();
});

test("finds one wrong character and a wrong format", () => {
  expect(gstinProblem("27AAPFU0938F1ZV")).toContain("check digit");
  expect(gstinProblem("27AAPFU0939F1Z")).toContain("format");
  for (const bad of ["001234567", "x27AAPFU0939F1ZV", "27AAPFU0939F1ZVx"]) expect(gstinProblem(bad)).toContain("format");
});
