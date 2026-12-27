import type { LineManufacturerOption } from "../../types/rfq.js";
import { normalizeManufacturerOptions } from "./lineManufacturers.js";

/**
 * Pairs lines from two lists that describe the same requested item.
 * Used to supersede older lines on re-upload and to merge document groups.
 */
export type PairableLine = {
  customerItemNumber: string;
  description: string;
  manufacturers?: LineManufacturerOption[];
  manufacturer: string;
  partNumber: string;
  quantity: string;
};

export type LinePair = { newIndex: number; oldIndex: number };

/** "00010" and "10" are the same item; "3.13.05" and "3.13.5" too. */
const itemNumberKey = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .split(".")
    .map((part) => part.replace(/^0+(?=\d)/, ""))
    .join(".");

const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

const words = (value: string) =>
  new Set(
    value
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length >= 2),
  );

/** Share of words the two descriptions have in common (0..1). */
export const descriptionSimilarity = (left: string, right: string) => {
  const a = words(left);
  const b = words(right);
  if (!a.size || !b.size) return 0;
  let shared = 0;
  a.forEach((word) => {
    if (b.has(word)) shared += 1;
  });
  return shared / (a.size + b.size - shared);
};

const partNumbers = (line: PairableLine) =>
  new Set(
    normalizeManufacturerOptions(
      line.manufacturers,
      line.manufacturer,
      line.partNumber,
    )
      .map((option) => compact(option.partNumber))
      .filter((part) => part.length >= 3),
  );

const sharesPartNumber = (left: PairableLine, right: PairableLine) => {
  const leftParts = partNumbers(left);
  if (!leftParts.size) return false;
  return [...partNumbers(right)].some((part) => leftParts.has(part));
};

const quantityKey = (value: string) => {
  const number = Number(value.replace(/,/g, "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(number) && value.trim() ? String(number) : compact(value);
};

const sameQuantity = (left: PairableLine, right: PairableLine) =>
  quantityKey(left.quantity) === quantityKey(right.quantity);

type Rule = (incoming: PairableLine, existing: PairableLine) => number;

/** Each rule returns a score > 0 when it accepts the pair; higher wins. */
const RULES: Rule[] = [
  (incoming, existing) => {
    const number = itemNumberKey(incoming.customerItemNumber);
    if (!number || number !== itemNumberKey(existing.customerItemNumber)) {
      return 0;
    }
    if (sharesPartNumber(incoming, existing)) return 2;
    if (!incoming.description.trim() && !existing.description.trim()) return 1;
    const similarity = descriptionSimilarity(
      incoming.description,
      existing.description,
    );
    return similarity >= 0.5 ? 1 + similarity : 0;
  },
  (incoming, existing) =>
    sharesPartNumber(incoming, existing) && sameQuantity(incoming, existing)
      ? 1
      : 0,
  (incoming, existing) => {
    if (!sameQuantity(incoming, existing)) return 0;
    const similarity = descriptionSimilarity(
      incoming.description,
      existing.description,
    );
    return similarity >= 0.85 ? similarity : 0;
  },
];

/**
 * One-to-one pairs between incoming and existing lines.
 * Rules run strongest first; positionFallback pairs leftovers at the same index.
 */
export const pairLines = (
  incoming: PairableLine[],
  existing: PairableLine[],
  options: { positionFallback?: boolean } = {},
): LinePair[] => {
  const pairs: LinePair[] = [];
  const usedIncoming = new Set<number>();
  const usedExisting = new Set<number>();

  for (const rule of RULES) {
    incoming.forEach((line, newIndex) => {
      if (usedIncoming.has(newIndex)) return;
      let best = -1;
      let bestScore = 0;
      existing.forEach((candidate, oldIndex) => {
        if (usedExisting.has(oldIndex)) return;
        const score = rule(line, candidate);
        if (score > bestScore) {
          best = oldIndex;
          bestScore = score;
        }
      });
      if (best < 0) return;
      usedIncoming.add(newIndex);
      usedExisting.add(best);
      pairs.push({ newIndex, oldIndex: best });
    });
  }

  if (options.positionFallback) {
    incoming.forEach((_, newIndex) => {
      if (usedIncoming.has(newIndex)) return;
      if (newIndex >= existing.length || usedExisting.has(newIndex)) return;
      usedIncoming.add(newIndex);
      usedExisting.add(newIndex);
      pairs.push({ newIndex, oldIndex: newIndex });
    });
  }

  return pairs.sort((left, right) => left.newIndex - right.newIndex);
};
