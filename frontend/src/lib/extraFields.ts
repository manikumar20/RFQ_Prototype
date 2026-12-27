import { ITEM_SCOPE_LABELS } from "@/constants/rfq";
import type {
  ExtraFieldValue,
  ItemScope,
  KeyValuePair,
  LineExtraFields,
  TemplateField,
} from "@/types/templates";

export const ITEM_SCOPE_KEY = "item_scope";

/** Template fields stored in line.extraFields (not the base line columns). */
export const optionalTemplateFields = (fields?: TemplateField[] | null) =>
  (fields ?? []).filter((field) => !field.isDefault);

const isKeyValueList = (value: unknown[]): value is KeyValuePair[] =>
  value.length > 0 && typeof value[0] === "object" && value[0] !== null;

export const normalizeExtraValue = (
  value: ExtraFieldValue | undefined,
): ExtraFieldValue => {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value.trim();
  if (isKeyValueList(value)) {
    return value
      .map((pair) => ({ name: pair.name.trim(), value: pair.value.trim() }))
      .filter((pair) => pair.name || pair.value);
  }
  return (value as string[]).map((item) => item.trim()).filter(Boolean);
};

export const extraValueIsEmpty = (value: ExtraFieldValue | undefined) => {
  const normalized = normalizeExtraValue(value);
  return typeof normalized === "string"
    ? !normalized
    : normalized.length === 0;
};

export const formatExtraValue = (
  value: ExtraFieldValue | undefined,
  key?: string,
) => {
  const normalized = normalizeExtraValue(value);
  if (typeof normalized === "string") {
    if (key === ITEM_SCOPE_KEY) {
      return ITEM_SCOPE_LABELS[normalized as ItemScope] ?? normalized;
    }
    return normalized;
  }
  if (isKeyValueList(normalized)) {
    return normalized
      .map((pair) => (pair.value ? `${pair.name}: ${pair.value}` : pair.name))
      .join("; ");
  }
  return (normalized as string[]).join(", ");
};

/** Only the given keys, cleaned; blanks are kept so the server clears them. */
export const pickExtraFields = (
  extraFields: LineExtraFields | undefined,
  keys: string[],
): LineExtraFields =>
  Object.fromEntries(
    keys.map((key) => [key, normalizeExtraValue(extraFields?.[key])]),
  );

/** "a; b" or "a, b" -> ["a", "b"]. Semicolons win so values can hold commas. */
export const parseListText = (text: string) =>
  text
    .split(text.includes(";") ? ";" : ",")
    .map((item) => item.trim())
    .filter(Boolean);

export const listToText = (value: ExtraFieldValue | undefined) =>
  Array.isArray(value) && !isKeyValueList(value)
    ? (value as string[]).join("; ")
    : typeof value === "string"
      ? value
      : "";

/** One "NAME: value" per line. */
export const parseKeyValueText = (text: string): KeyValuePair[] =>
  text
    .split("\n")
    .map((row) => {
      const at = row.indexOf(":");
      if (at === -1) return { name: row.trim(), value: "" };
      return { name: row.slice(0, at).trim(), value: row.slice(at + 1).trim() };
    })
    .filter((pair) => pair.name || pair.value);

export const keyValueToText = (value: ExtraFieldValue | undefined) =>
  Array.isArray(value) && isKeyValueList(value)
    ? value
        .map((pair) => (pair.value ? `${pair.name}: ${pair.value}` : pair.name))
        .join("\n")
    : typeof value === "string"
      ? value
      : "";
