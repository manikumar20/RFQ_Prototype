import { unitCodeFor } from "../../config/units.js";
import { quantityNumber } from "./fieldEvidence.js";

/** Field values by catalogue key. Null: the document does not state it. */
export type LabelledLine = Record<string, string | null>;
export type ReadLine = Record<string, string>;

/**
 * CORRECT: right value, or rightly left empty. MISSING: stated but not read.
 * WRONG: another value. INVENTED: a value where the document has none.
 */
export type Verdict = "CORRECT" | "MISSING" | "WRONG" | "INVENTED";
export type FieldResult = {
  line: string;
  key: string;
  expected: string | null;
  found: string | null;
  verdict: Verdict;
};

const plain = (text: string) =>
  text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Case, spacing, digit grouping and the order of list entries do not matter,
 * nor how a unit is written ("pc" is read as PCS).
 */
const sameValue = (key: string, expected: string, found: string) => {
  if (key === "uom" && unitCodeFor(expected) && unitCodeFor(expected) === unitCodeFor(found)) {
    return true;
  }
  const [left, right] = [quantityNumber(expected), quantityNumber(found)];
  if (left !== null && right !== null) return left === right;
  const entries = (text: string) => text.split("\n").map(plain).filter(Boolean).sort().join("\n");
  return entries(expected) === entries(found);
};

const judge = (key: string, expected: string | null, found: string): Verdict => {
  if (!expected) return found ? "INVENTED" : "CORRECT";
  if (!found) return "MISSING";
  return sameValue(key, expected, found) ? "CORRECT" : "WRONG";
};

/** The read line with the same item number, else the one with the same description. */
const takeMatch = (label: LabelledLine, left: ReadLine[]): ReadLine | undefined => {
  for (const key of ["line_no", "short_description"]) {
    const expected = label[key];
    const index = expected
      ? left.findIndex((line) => line[key] && sameValue(key, expected, line[key]))
      : -1;
    if (index >= 0) return left.splice(index, 1)[0];
  }
  return undefined;
};

/** Only labelled fields are scored; a line nobody labelled counts as invented. */
export const scoreLines = (labels: LabelledLine[], read: ReadLine[]): FieldResult[] => {
  const left = [...read];
  const results = labels.flatMap((label, index) => {
    const line = takeMatch(label, left);
    return Object.entries(label).map(([key, expected]) => ({
      line: label.line_no || `#${index + 1}`,
      key,
      expected,
      found: line?.[key] || null,
      // A line that was not found did not get its empty fields right either.
      verdict: line ? judge(key, expected, line[key] ?? "") : ("MISSING" as const),
    }));
  });
  const keys = new Set(labels.flatMap((label) => Object.keys(label)));
  for (const line of left) {
    for (const [key, found] of Object.entries(line)) {
      if (!found || !keys.has(key)) continue;
      results.push({ line: line.line_no || "extra", key, expected: null, found, verdict: "INVENTED" });
    }
  }
  return results;
};

/** Share of correct fields, 0 to 1; null when nothing was labelled. */
export const accuracyOf = (results: FieldResult[]): number | null =>
  results.length
    ? results.filter((row) => row.verdict === "CORRECT").length / results.length
    : null;
