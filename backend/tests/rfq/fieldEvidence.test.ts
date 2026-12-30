import { expect, it } from "vitest";
import {
  lineProblems,
  parseSources,
  quantityNumber,
  resolveSource,
  statedLineCount,
  valueInText,
} from "../../src/services/rfq/fieldEvidence.js";

const lines = [
  { text: "Request for quotation", page: 1, location: "" },
  { text: "10  Ball Valve 2in 600#  4 PCS", page: 2, location: "" },
];

it("points at the page and text of the cited line, and checks the value there", () => {
  const [ref] = parseSources(["quantity L2 0.95"]);
  expect(resolveSource(ref, "quantity", "4", lines)).toMatchObject({
    page: 2,
    span: lines[1]!.text,
    sourceCheck: "FOUND",
    confidence: 0.95,
  });
  expect(resolveSource(ref, "quantity", "40", lines).sourceCheck).toBe("NOT_FOUND");
});

it("a missing, malformed or out-of-range source is shown as not found", () => {
  expect(parseSources(["quantity line two", "quantity L2 7"])).toEqual([]);
  expect(resolveSource(undefined, "quantity", "4", lines)).toMatchObject({
    span: null,
    sourceCheck: "NOT_FOUND",
  });
  const [ref] = parseSources(["quantity L99 0.9"]);
  expect(resolveSource(ref, "quantity", "4", lines).sourceCheck).toBe("NOT_FOUND");
});

it("a scan gets its page only, unchecked", () => {
  const [ref] = parseSources(["quantity P2 0.7"]);
  expect(resolveSource(ref, "quantity", "4", [], 5)).toMatchObject({
    page: 6,
    span: null,
    sourceCheck: "UNCHECKED",
  });
});

it("quantities are compared as numbers and never guessed", () => {
  expect(quantityNumber("1,200")).toBe(1200);
  expect(quantityNumber("2.5")).toBe(2.5);
  expect(quantityNumber("as required")).toBeNull();
  expect(quantityNumber("")).toBeNull();
  expect(valueInText("quantity", "1200", "qty 1,200 pcs")).toBe(true);
  expect(valueInText("quantity", "12", "qty 1,200 pcs")).toBe(false);
});

it("flags missing or odd quantities and units, and reads a stated line count", () => {
  expect(lineProblems({ quantity: "4", unitOfMeasure: "PCS" })).toEqual([]);
  expect(lineProblems({ quantity: "", unitOfMeasure: "" })).toHaveLength(2);
  expect(lineProblems({ quantity: "0", unitOfMeasure: "PCS" })).toEqual(["Quantity is zero."]);
  expect(lineProblems({ quantity: "lot", unitOfMeasure: "zorks" })).toHaveLength(2);
  expect(statedLineCount([{ text: "Total items: 12", page: 1, location: "" }])).toBe(12);
  expect(statedLineCount(lines)).toBeNull();
});
