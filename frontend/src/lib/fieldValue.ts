import type { SpecReviewField } from "@/types/evidence";
import type { FieldDataType } from "@/types/templates";

/** How a value with several entries is typed: one entry per line. */
export const VALUE_HINTS: Partial<Record<FieldDataType, string>> = {
  LIST: "One entry per line",
  KEY_VALUE: "One per line: name | value",
  MANUFACTURER_LIST: "One per line: manufacturer | part number",
};

const PAIR_KEYS: Partial<Record<FieldDataType, [string, string]>> = {
  KEY_VALUE: ["name", "value"],
  MANUFACTURER_LIST: ["name", "partNumber"],
};

/** Typed text back to the shape the server stores. */
export const parseFieldValue = (dataType: FieldDataType, text: string) => {
  if (!VALUE_HINTS[dataType]) return text.trim();
  const entries = text
    .split("\n")
    .map((entry) => entry.trim())
    .filter(Boolean);
  const pair = PAIR_KEYS[dataType];
  if (!pair) return entries;
  return entries.map((entry) => {
    const [first = "", ...rest] = entry.split("|");
    return { [pair[0]]: first.trim(), [pair[1]]: rest.join("|").trim() };
  });
};

export const isReviewed = (field: SpecReviewField) =>
  field.status !== "UNVERIFIED";

/** Mandatory and still empty or unverified: blocks sourcing. */
export const isBlocking = (field: SpecReviewField) =>
  field.required &&
  (field.value ? !isReviewed(field) : field.status !== "EXCEPTION");

/**
 * Fields "Verify line" may confirm together. A value that is not in the text it
 * is said to come from has to be checked on its own.
 */
export const canVerifyTogether = (field: SpecReviewField) =>
  Boolean(field.value) &&
  !isReviewed(field) &&
  !field.clarification &&
  field.evidence !== null &&
  field.evidence.origin !== "UNKNOWN" &&
  field.evidence.sourceCheck === "FOUND";
