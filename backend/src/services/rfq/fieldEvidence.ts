import { unitCodeFor } from "../../config/units.js";
import {
  EVIDENCE_ORIGINS,
  SOURCE_CHECKS,
  type FieldSource,
  type SourceCheck,
} from "../../types/evidence.js";
import type { RfqLineItemInput } from "../../types/rfq.js";
import type { ExtraFieldValue } from "../../types/templates.js";
import type { DocumentLine } from "./documentLines.js";

/** Turns the reader's line references into evidence, checked by code. */

const MAX_CITED_LINES = 6;
const SPAN_MAX_CHARS = 600;
/** Share of a description's words that must be in the cited text. */
const MIN_WORD_SHARE = 0.8;

/** "quantity L12 0.95", "short_description L12-L14 0.9" or "quantity P3 0.7". */
const SOURCE = /^(\w+)\s+([LP])(\d+)(?:-[LP]?(\d+))?\s+(0(?:\.\d+)?|1(?:\.0+)?)$/;

export type SourceRef = {
  key: string;
  kind: "L" | "P";
  from: number;
  to: number;
  confidence: number;
};

/** Entries in any other shape are dropped, so the field shows no source. */
export const parseSources = (sources: string[]): SourceRef[] =>
  sources.flatMap((entry) => {
    const match = SOURCE.exec(entry.trim());
    if (!match) return [];
    const from = Number(match[3]);
    const to = Math.max(from, Number(match[4] ?? from));
    return [
      {
        key: match[1] ?? "",
        kind: match[2] as "L" | "P",
        from,
        to: Math.min(to, from + MAX_CITED_LINES - 1),
        confidence: Number(match[5]),
      },
    ];
  });

export const SOURCES_PROMPT =
  'sources: one entry for every field you filled, written as "<field> <tag> <confidence>". <tag> is the [L..] tag at the start of the text line the value was read from, e.g. L12, or a range such as L12-L14. For a scan or image without tags use P and the page number, e.g. P1. <confidence> is 0 to 1: how sure you are that the value is right. Example: "quantity L12 0.95". Leave out a field whose place you cannot name; never guess a tag. The tags are not part of the document, so never copy them into a value.';

export const sourcesSchema = (fieldKeys: string[]) => ({
  type: "array",
  description: `Where each filled field was read: "<field> <tag> <confidence>". Field names: ${fieldKeys.join(", ")}.`,
  items: { type: "string" },
});

const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const words = (value: string) => value.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** Number behind a printed quantity, or null when it is not a plain number. */
export const quantityNumber = (value: string): number | null => {
  const text = value.trim().replace(/,(?=\d{3}(\D|$))/g, "");
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : null;
};

const CURRENCY_NAMES: Record<string, RegExp> = {
  USD: /\$|us dollar/i,
  AED: /dirham/i,
  EUR: /€|euro/i,
  GBP: /£|pound sterling/i,
  SAR: /saudi riyal/i,
  INR: /₹|rupee/i,
};

const textHolds = (value: string, text: string) => {
  const wanted = compact(value);
  if (wanted && compact(text).includes(wanted)) return true;
  const all = words(value).filter((word) => word.length > 1);
  if (all.length < 3) return false;
  const present = new Set(words(text));
  return (
    all.filter((word) => present.has(word)).length / all.length >= MIN_WORD_SHARE
  );
};

/** Whether the cited text really holds the value. */
export const valueInText = (key: string, value: string, text: string) => {
  if (key === "quantity") {
    const wanted = quantityNumber(value);
    return (
      wanted !== null &&
      (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).some(
        (found) => Number(found.replace(/,/g, "")) === wanted,
      )
    );
  }
  if (key === "uom") {
    const code = unitCodeFor(value) || value.toUpperCase();
    return (text.match(/[a-z][a-z0-9]*/gi) ?? []).some(
      (word) => (unitCodeFor(word) || word.toUpperCase()) === code,
    );
  }
  if (key === "line_no") {
    return text
      .split(/\s+/)
      .some((word) => word.replace(/[.:)]+$/, "") === value.trim());
  }
  if (key === "currency" || key === "rfq_currency") {
    return (
      new RegExp(`\\b${value.replace(/\W/g, "")}\\b`, "i").test(text) ||
      Boolean(CURRENCY_NAMES[value.toUpperCase()]?.test(text))
    );
  }
  // Lists and name/value pairs are shown one per line; every entry must be there.
  return value
    .split("\n")
    .every((entry) =>
      entry
        .split(" | ")
        .every((part) => !part.trim() || textHolds(part, text)),
    );
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

/** Dates are rewritten as YYYY-MM-DD, so their parts are looked for instead. */
const dateInText = (value: string, text: string) => {
  const parts = ISO_DATE.exec(value);
  if (!parts) return false;
  const [, year = "", month = "", day = ""] = parts;
  const numbers = (text.match(/\d+/g) ?? []).map(Number);
  const hasMonth =
    numbers.includes(Number(month)) ||
    new RegExp(MONTHS[Number(month) - 1] ?? "-", "i").test(text);
  return (
    hasMonth &&
    numbers.includes(Number(day)) &&
    (numbers.includes(Number(year)) || numbers.includes(Number(year) % 100))
  );
};

const checkValue = (key: string, value: string, span: string): SourceCheck =>
  valueInText(key, value, span) || dateInText(value, span)
    ? SOURCE_CHECKS.FOUND
    : SOURCE_CHECKS.NOT_FOUND;

export const noSource = (key: string): FieldSource => ({
  key,
  origin: EVIDENCE_ORIGINS.AI,
  page: null,
  location: "",
  span: null,
  sourceCheck: SOURCE_CHECKS.NOT_FOUND,
  confidence: null,
});

/**
 * Evidence for one value. `lines` is the whole document; it is empty for a
 * scan, where only the page (counted from firstPage) can be recorded.
 */
export const resolveSource = (
  ref: SourceRef | undefined,
  key: string,
  value: string,
  lines: DocumentLine[],
  firstPage = 1,
): FieldSource => {
  if (!ref) return noSource(key);
  if (ref.kind === "P") {
    if (lines.length) return { ...noSource(key), confidence: ref.confidence };
    return {
      ...noSource(key),
      page: firstPage + ref.from - 1,
      location: "Scan",
      sourceCheck: SOURCE_CHECKS.UNCHECKED,
      confidence: ref.confidence,
    };
  }
  const cited = lines.slice(ref.from - 1, ref.to);
  const first = cited[0];
  if (!first) return { ...noSource(key), confidence: ref.confidence };
  const span = cited
    .map((line) => line.text.trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, SPAN_MAX_CHARS);
  return {
    key,
    origin: EVIDENCE_ORIGINS.AI,
    page: first.page,
    location: first.location,
    span: span || null,
    sourceCheck: checkValue(key, value, span),
    confidence: ref.confidence,
  };
};

/** One readable text per value: list entries on their own lines. */
export const extraFieldText = (value: ExtraFieldValue | undefined): string => {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  return value
    .map((entry) =>
      typeof entry === "string" ? entry : `${entry.name} | ${entry.value}`,
    )
    .join("\n");
};

/** Every filled field of a line as text, by catalogue key. */
export const lineFieldValues = (
  line: RfqLineItemInput,
): Record<string, string> => {
  const values: Record<string, string> = {
    line_no: line.customerItemNumber,
    short_description: line.description,
    product_name: line.productName,
    technical_specification: line.technicalSpecification,
    quantity: line.quantity,
    uom: line.unitOfMeasure,
    currency: line.currency,
    manufacturers: line.manufacturers
      .map((maker) =>
        [maker.name, maker.partNumber].filter((part) => part.trim()).join(" | "),
      )
      .join("\n"),
  };
  Object.entries(line.extraFields ?? {}).forEach(([key, value]) => {
    values[key] = extraFieldText(value);
  });
  return Object.fromEntries(
    Object.entries(values)
      .map(([key, value]) => [key, value.trim()])
      .filter(([, value]) => value),
  );
};

/** Problems in a line that a person should look at; empty when it looks right. */
export const lineProblems = (line: {
  quantity: string;
  unitOfMeasure: string;
}): string[] => {
  const problems: string[] = [];
  const quantity = quantityNumber(line.quantity);
  if (!line.quantity.trim()) problems.push("Quantity is missing.");
  else if (quantity === null) {
    problems.push(`Quantity "${line.quantity}" is not a number.`);
  } else if (quantity === 0) problems.push("Quantity is zero.");
  if (!line.unitOfMeasure.trim()) problems.push("Unit is missing.");
  else if (!unitCodeFor(line.unitOfMeasure)) {
    problems.push(`Unit "${line.unitOfMeasure}" is not recognised.`);
  }
  return problems;
};

const STATED_COUNT =
  /\b(?:total\s+(?:(?:number|no\.?)\s+of\s+)?|(?:number|no\.?)\s+of\s+)(?:line\s+)?items?\s*[:=\t-]?\s*(\d{1,4})\b/i;

/** Line count the document itself states ("Total items: 12"), if any. */
export const statedLineCount = (lines: DocumentLine[]): number | null => {
  for (const line of lines) {
    const count = Number(STATED_COUNT.exec(line.text)?.[1]);
    if (count) return count;
  }
  return null;
};
