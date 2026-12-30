import { expect, it } from "vitest";
import { accuracyOf, scoreLines } from "../../src/services/rfq/accuracyScore.js";

it("scores each labelled field as correct, missing, wrong or invented", () => {
  const results = scoreLines(
    [
      { line_no: "1", quantity: "1,000", uom: "PCS", currency: null, manufacturers: "A | 1\nB | 2" },
      { line_no: "2", quantity: "5", uom: "SET", currency: null },
      { line_no: "3", quantity: "7" },
    ],
    [
      { line_no: "2", quantity: "6", currency: "USD", product_name: "not labelled" },
      { line_no: "1", quantity: "1000", uom: "pcs", manufacturers: "B | 2\nA | 1" },
      { line_no: "9", quantity: "3" },
    ],
  );
  const verdicts = (line: string) =>
    Object.fromEntries(results.filter((row) => row.line === line).map((row) => [row.key, row.verdict]));
  expect(verdicts("1")).toEqual({ line_no: "CORRECT", quantity: "CORRECT", uom: "CORRECT", currency: "CORRECT", manufacturers: "CORRECT" });
  expect(verdicts("2")).toEqual({ line_no: "CORRECT", quantity: "WRONG", uom: "MISSING", currency: "INVENTED" });
  expect(verdicts("3")).toEqual({ line_no: "MISSING", quantity: "MISSING" });
  expect(verdicts("9")).toEqual({ line_no: "INVENTED", quantity: "INVENTED" });
  // 6 of 13 fields are right.
  expect(accuracyOf(results)).toBeCloseTo(6 / 13);
  expect(accuracyOf([])).toBeNull();
});
