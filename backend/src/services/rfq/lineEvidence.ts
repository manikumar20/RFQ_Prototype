import {
  closeClarification,
} from "../../db/rfq/taskDb.js";
import {
  listFieldEvidence,
  markFieldCorrected,
  markFieldVerified,
  saveReadEvidence,
  setQuantityUnit,
  type ReadField,
} from "../../db/rfq/evidenceDb.js";
import {
  EVIDENCE_ORIGINS,
  EVIDENCE_STATUSES,
  SOURCE_CHECKS,
  type FieldEvidence,
  type FieldSource,
} from "../../types/evidence.js";
import type {
  ExtractedLineItem,
  RfqDocument,
  RfqLineItem,
  RfqLineItemInput,
} from "../../types/rfq.js";
import type { ExtraFieldValue } from "../../types/templates.js";
import { lineFieldValues, noSource, valueInText } from "./fieldEvidence.js";
import { withManufacturerOptions } from "./lineManufacturers.js";

/** Keeps a line's evidence in step with its values. */

export const isReviewed = (evidence: Pick<FieldEvidence, "status">) =>
  evidence.status !== EVIDENCE_STATUSES.UNVERIFIED;

/** A copy of the line with one field replaced, whichever way it is stored. */
export const withLineValue = (
  line: RfqLineItemInput,
  key: string,
  value: unknown,
): RfqLineItemInput => {
  const text = typeof value === "string" ? value.trim() : "";
  switch (key) {
    case "line_no":
      return { ...line, customerItemNumber: text };
    case "short_description":
      return { ...line, description: text };
    case "product_name":
      return { ...line, productName: text };
    case "technical_specification":
      return { ...line, technicalSpecification: text };
    case "quantity":
      return { ...line, quantity: text };
    case "uom":
      return { ...line, unitOfMeasure: text };
    case "currency":
      return { ...line, currency: text };
    case "manufacturers":
      return withManufacturerOptions({
        ...line,
        manufacturers: value as RfqLineItemInput["manufacturers"],
        manufacturer: "",
        partNumber: "",
      });
    default:
      return {
        ...line,
        extraFields: { ...line.extraFields, [key]: value as ExtraFieldValue },
      };
  }
};

/** The stored (not text) value of a field; the reverse of withLineValue. */
export const rawLineValue = (line: RfqLineItemInput, key: string): unknown => {
  if (key === "manufacturers") return line.manufacturers;
  const extra = line.extraFields?.[key];
  return extra === undefined ? (lineFieldValues(line)[key] ?? "") : extra;
};

/** Values a user already reviewed win over anything read later. */
export const keepReviewedValues = (
  current: RfqLineItemInput,
  next: RfqLineItemInput,
  evidence: FieldEvidence[],
): RfqLineItemInput =>
  evidence
    .filter(isReviewed)
    .reduce(
      (line, { key }) => withLineValue(line, key, rawLineValue(current, key)),
      next,
    );

type Candidate = FieldSource & {
  value: string | null;
  documentId: number | null;
  documentVersion: number | null;
};

/**
 * Evidence for each value: the reading that gave exactly this value, or, when
 * several readings were combined, the first one, checked again.
 */
const evidenceFor = (
  values: Record<string, string>,
  candidates: Candidate[],
): ReadField[] =>
  Object.entries(values).map(([key, value]) => {
    const own = candidates.filter((candidate) => candidate.key === key);
    const source = own.find((candidate) => candidate.value === value) ?? own[0];
    const unit = key === "quantity" ? (values.uom ?? null) : null;
    if (!source) {
      return {
        ...noSource(key),
        value,
        unit,
        documentId: null,
        documentVersion: null,
      };
    }
    return {
      ...source,
      value,
      unit,
      sourceCheck:
        source.value === value || !source.span
          ? source.sourceCheck
          : valueInText(key, value, source.span)
            ? SOURCE_CHECKS.FOUND
            : SOURCE_CHECKS.NOT_FOUND,
    };
  });

type DocumentRef = Pick<RfqDocument, "id" | "version">;

/** After an extracted item was inserted, or merged into a line. */
export const recordReadLine = async (
  line: RfqLineItem,
  item: ExtractedLineItem,
  document: DocumentRef,
  before: FieldEvidence[],
) => {
  const own = lineFieldValues(item);
  const candidates: Candidate[] = [
    ...item.sources.map((source) => ({
      ...source,
      value: own[source.key] ?? null,
      documentId: document.id,
      documentVersion: document.version,
    })),
    ...before,
  ];
  // An item number the document does not print was given by the app.
  if (!item.customerItemNumber.trim() && !before.some(({ key }) => key === "line_no")) {
    candidates.push(systemItemNumber(line.customerItemNumber));
  }
  await saveReadEvidence(
    line.rfqId,
    line.id,
    evidenceFor(lineFieldValues(line), candidates),
  );
};

const systemItemNumber = (value: string): Candidate => ({
  ...noSource("line_no"),
  origin: EVIDENCE_ORIGINS.SYSTEM,
  sourceCheck: SOURCE_CHECKS.UNCHECKED,
  value,
  documentId: null,
  documentVersion: null,
});

export const recordSystemItemNumber = (line: RfqLineItem) =>
  saveReadEvidence(line.rfqId, line.id, [
    { ...systemItemNumber(line.customerItemNumber), value: line.customerItemNumber },
  ]);

/** After one line took over the values of another (document groups). */
export const recordMergedLine = async (
  line: RfqLineItem,
  mergedLineItemId: number,
) => {
  const evidence = await listFieldEvidence(line.rfqId, [
    line.id,
    mergedLineItemId,
  ]);
  await saveReadEvidence(
    line.rfqId,
    line.id,
    evidenceFor(lineFieldValues(line), [
      ...evidence.filter((row) => row.lineItemId === line.id),
      ...evidence.filter((row) => row.lineItemId === mergedLineItemId),
    ]),
  );
};

/** A line typed by a user: the user is the source of every value. */
export const recordTypedLine = async (line: RfqLineItem, userId: number) => {
  const values = lineFieldValues(line);
  for (const [key, value] of Object.entries(values)) {
    await markFieldVerified({
      rfqId: line.rfqId,
      lineItemId: line.id,
      key,
      value,
      unit: key === "quantity" ? (values.uom ?? null) : null,
      userId,
      origin: EVIDENCE_ORIGINS.MANUAL,
    });
  }
};

/** Records every field a user changed; returns the changes for the audit trail. */
export const recordLineEdits = async (
  before: RfqLineItem,
  after: RfqLineItem,
  userId: number,
) => {
  const [from, to] = [lineFieldValues(before), lineFieldValues(after)];
  const changed = [...new Set([...Object.keys(from), ...Object.keys(to)])]
    .filter((key) => from[key] !== to[key])
    .map((key) => ({ key, from: from[key] ?? null, to: to[key] ?? null }));
  for (const change of changed) {
    await markFieldCorrected({
      rfqId: after.rfqId,
      lineItemId: after.id,
      key: change.key,
      value: change.to,
      unit: change.key === "quantity" ? (to.uom ?? null) : null,
      userId,
    });
    if (change.key === "uom") await setQuantityUnit(after.id, change.to);
    if (change.to !== null) {
      await closeClarification(after.rfqId, after.id, change.key, userId);
    }
  }
  return changed;
};
