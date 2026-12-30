import { listRfqApprovalTasks } from "../../db/approvals/approvalDb.js";
import { withTransaction } from "../../db/_shared/index.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import {
  listFieldEvidence,
  markFieldCorrected,
  markFieldVerified,
  reopenField,
} from "../../db/rfq/evidenceDb.js";
import {
  findRfqById,
  listActiveLineItems,
  listRfqDocuments,
  mergeRfqHeaderFields,
  updateLineItem,
  updateRfqHeader,
} from "../../db/rfq/rfqDb.js";
import {
  closeClarification,
  listOpenTasks,
  openClarification,
} from "../../db/rfq/taskDb.js";
import type { AuthUser } from "../../types/auth.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES, type AuditAction } from "../../types/audit.js";
import {
  EVIDENCE_ORIGINS,
  EVIDENCE_STATUSES,
  type FieldEvidence,
  type SpecReview,
  type SpecReviewField,
} from "../../types/evidence.js";
import type { Rfq, RfqDocument, RfqLineItem } from "../../types/rfq.js";
import type { TemplateField } from "../../types/templates.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { cleanExtraFieldValue, requiredFor } from "../templates/extraFieldValues.js";
import { fieldsForRfq } from "../templates/templateService.js";
import { lineFieldValues, lineProblems, quantityNumber } from "./fieldEvidence.js";
import {
  HEADER_FIELDS,
  hasOwnColumn,
  headerValue,
  withHeaderValue,
} from "./headerFields.js";
import {
  isReviewed,
  rawLineValue,
  recordLineEdits,
  withLineValue,
} from "./lineEvidence.js";
import { DOCUMENT_EXTRACTION_STATUSES, rfqDocumentsLocked } from "./rfqConstants.js";

/** A field on the RFQ header (lineItemId null) or on one line. */
export type FieldRef = { lineItemId: number | null; key: string };

const refKey = ({ lineItemId, key }: FieldRef) => `${lineItemId ?? 0}:${key}`;

const requiredFieldsOf = (line: RfqLineItem, fields: TemplateField[]) => {
  const scope = line.extraFields.item_scope;
  return fields.filter((field) =>
    requiredFor(field, typeof scope === "string" ? scope : ""),
  );
};

export type LineGateResult = {
  lineItemId: number;
  customerItemNumber: string;
  /** Labels of mandatory fields that are empty. */
  missing: string[];
  /** Labels of mandatory fields nobody has verified. */
  unverified: string[];
};

/**
 * Mandatory-field gate: every mandatory field of every active line must be
 * filled and reviewed by a person, or have an approved exception, whatever
 * the reader's confidence.
 */
export const linesNotReady = (
  lines: RfqLineItem[],
  fields: TemplateField[],
  evidence: FieldEvidence[],
): LineGateResult[] => {
  const reviewed = new Map(
    evidence
      .filter(isReviewed)
      .map((row) => [
        refKey({ lineItemId: row.lineItemId, key: row.key }),
        row.value,
      ]),
  );
  // Empty with an approved exception.
  const waived = new Set(
    evidence
      .filter((row) => row.status === EVIDENCE_STATUSES.EXCEPTION && row.value === null)
      .map((row) => refKey({ lineItemId: row.lineItemId, key: row.key })),
  );
  return lines.flatMap((line) => {
    const values = lineFieldValues(line);
    const required = requiredFieldsOf(line, fields);
    const missing = required.filter(
      (field) =>
        !values[field.key] &&
        !waived.has(refKey({ lineItemId: line.id, key: field.key })),
    );
    const unverified = required.filter(
      (field) =>
        values[field.key] &&
        // Compared by value: a review counts only for the value it was given to.
        reviewed.get(refKey({ lineItemId: line.id, key: field.key })) !==
          values[field.key],
    );
    if (!missing.length && !unverified.length) return [];
    return [
      {
        lineItemId: line.id,
        customerItemNumber: line.customerItemNumber,
        missing: missing.map((field) => field.label),
        unverified: unverified.map((field) => field.label),
      },
    ];
  });
};

export const buildSpecReview = async (rfq: Rfq): Promise<SpecReview> => {
  const [lines, fields, evidence, tasks, approvals] = await Promise.all([
    listActiveLineItems(rfq.id),
    fieldsForRfq(rfq),
    listFieldEvidence(rfq.id),
    listOpenTasks(rfq.id),
    listRfqApprovalTasks(rfq.id),
  ]);
  const evidenceByRef = new Map(evidence.map((row) => [refKey(row), row]));
  const taskByRef = new Map(
    tasks.map((task) => [
      refKey({ lineItemId: task.lineItemId, key: task.fieldKey }),
      task,
    ]),
  );
  const reviewField = (
    lineItemId: number | null,
    field: { key: string; label: string; dataType: string },
    required: boolean,
    value: string,
    rawValue: unknown,
  ): SpecReviewField => {
    const ref = refKey({ lineItemId, key: field.key });
    const row = evidenceByRef.get(ref) ?? null;
    return {
      key: field.key,
      label: field.label,
      dataType: field.dataType,
      required,
      value: value || null,
      rawValue,
      status:
        row && (row.value ?? "") === value
          ? row.status
          : EVIDENCE_STATUSES.UNVERIFIED,
      evidence: row,
      clarification: taskByRef.get(ref) ?? null,
      // Newest first.
      exception:
        approvals.find(
          ({ scope, payload }) =>
            scope === "EXCEPTION" &&
            payload.kind === "FIELD" &&
            payload.lineItemId === lineItemId &&
            payload.fieldKey === field.key,
        ) ?? null,
    };
  };
  return {
    editable: !rfqDocumentsLocked(rfq.status),
    readyForSourcing:
      lines.length > 0 && !linesNotReady(lines, fields, evidence).length,
    header: HEADER_FIELDS.map((field) => {
      const value = headerValue(rfq, field.key);
      return reviewField(null, field, false, value, value);
    }),
    lines: lines.map((line) => {
      const values = lineFieldValues(line);
      const required = new Set(
        requiredFieldsOf(line, fields).map((field) => field.key),
      );
      return {
        lineItemId: line.id,
        customerItemNumber: line.customerItemNumber,
        description: line.description,
        problems: lineProblems(line),
        fields: fields.map((field) =>
          reviewField(
            line.id,
            field,
            required.has(field.key),
            values[field.key] ?? "",
            rawLineValue(line, field.key),
          ),
        ),
      };
    }),
  };
};

/** Open a clarification for every mandatory field no document gave a value for. */
export const requestMissingFields = (rfq: Rfq) =>
  withTransaction(async () => {
    const [lines, fields] = await Promise.all([
      listActiveLineItems(rfq.id),
      fieldsForRfq(rfq),
    ]);
    for (const line of lines) {
      const values = lineFieldValues(line);
      for (const field of requiredFieldsOf(line, fields)) {
        if (values[field.key]) continue;
        const note = `${field.label} is mandatory and was not found.`;
        const task = await openClarification({
          rfqId: rfq.id,
          lineItemId: line.id,
          fieldKey: field.key,
          note,
          userId: null,
        });
        if (!task.created) continue;
        await recordAudit({
          actorId: null,
          action: AUDIT_ACTIONS.CLARIFICATION_REQUESTED,
          entityType: AUDIT_ENTITIES.TASK,
          entityId: task.id,
          rfqId: rfq.id,
          data: { lineItemId: line.id, fieldKey: field.key, note },
        });
      }
    }
  });

/** Lines of a document that is being read may still change under the user. */
export const assertNotBeingRead = (
  line: Pick<RfqLineItem, "sourceDocumentId">,
  documents: RfqDocument[],
) => {
  const document = documents.find((row) => row.id === line.sourceDocumentId);
  if (
    document?.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.RUNNING ||
    document?.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.PENDING
  ) {
    throw AppError(
      HTTP_STATUS.CONFLICT,
      "This line's document is still being read. Wait for it to finish.",
      { code: "EXTRACTION_RUNNING" },
    );
  }
};

const fieldNotFound = () =>
  AppError(HTTP_STATUS.NOT_FOUND, "Field not found on this RFQ.", {
    code: "FIELD_NOT_FOUND",
  });

const assertReviewable = (rfq: Rfq) => {
  if (!rfqDocumentsLocked(rfq.status)) return;
  throw AppError(
    HTTP_STATUS.BAD_REQUEST,
    "Fields cannot be reviewed after sourcing has started.",
    { code: "RFQ_FIELDS_LOCKED" },
  );
};

type Target =
  | { line: null; field: { key: string; label: string }; value: string }
  | { line: RfqLineItem; field: TemplateField; value: string };

/** Loads what the reviewed fields currently hold. */
const loadTargets = async (rfq: Rfq, refs: FieldRef[]): Promise<Target[]> => {
  const [lines, fields, documents] = await Promise.all([
    listActiveLineItems(rfq.id),
    fieldsForRfq(rfq),
    listRfqDocuments(rfq.id),
  ]);
  return refs.map(({ lineItemId, key }) => {
    if (lineItemId === null) {
      const field = HEADER_FIELDS.find((row) => row.key === key);
      if (!field) throw fieldNotFound();
      return { line: null, field, value: headerValue(rfq, key) };
    }
    const line = lines.find((row) => row.id === lineItemId);
    const field = fields.find((row) => row.key === key);
    if (!line || !field) throw fieldNotFound();
    assertNotBeingRead(line, documents);
    return { line, field, value: lineFieldValues(line)[key] ?? "" };
  });
};

const auditField = (
  rfqId: number,
  ref: FieldRef,
  user: AuthUser,
  action: AuditAction,
  data: Record<string, unknown>,
) =>
  recordAudit({
    actorId: user.sub,
    action,
    entityType: AUDIT_ENTITIES.FIELD,
    entityId: refKey(ref),
    rfqId,
    data: { lineItemId: ref.lineItemId, fieldKey: ref.key, ...data },
  });

export const assertUsableQuantity = (value: string) => {
  if (quantityNumber(value)) return;
  throw AppError(
    HTTP_STATUS.BAD_REQUEST,
    `Quantity must be a number above zero, not "${value}".`,
    { code: "QUANTITY_INVALID" },
  );
};

/** Confirms values as shown. `value` is what the user saw when confirming. */
export const verifyFields = (
  rfq: Rfq,
  items: (FieldRef & { value: string })[],
  user: AuthUser,
) =>
  withTransaction(async () => {
    assertReviewable(rfq);
    const targets = await loadTargets(rfq, items);
    for (const [index, target] of targets.entries()) {
      const item = items[index];
      if (!item) continue;
      const { value, line, field } = target;
      if (!value) {
        throw AppError(
          HTTP_STATUS.BAD_REQUEST,
          `${field.label} is empty. Enter a value or ask for clarification.`,
          { code: "FIELD_EMPTY" },
        );
      }
      if (value !== item.value) {
        throw AppError(
          HTTP_STATUS.CONFLICT,
          `${field.label} has changed since you opened it. Check it again.`,
          { code: "FIELD_CHANGED" },
        );
      }
      if (line && field.key === "quantity") assertUsableQuantity(value);
      await markFieldVerified({
        rfqId: rfq.id,
        lineItemId: item.lineItemId,
        key: field.key,
        value,
        unit: line && field.key === "quantity" ? line.unitOfMeasure || null : null,
        userId: user.sub,
        origin: EVIDENCE_ORIGINS.UNKNOWN,
      });
      await closeClarification(rfq.id, item.lineItemId, field.key, user.sub);
      await auditField(rfq.id, item, user, AUDIT_ACTIONS.FIELD_VERIFIED, {
        value,
      });
    }
  });

const makersFrom = (value: unknown) =>
  (Array.isArray(value) ? value : []).flatMap((entry) => {
    const { name, partNumber } = (entry ?? {}) as Record<string, unknown>;
    const maker = {
      name: typeof name === "string" ? name.trim() : "",
      partNumber: typeof partNumber === "string" ? partNumber.trim() : "",
    };
    return maker.name || maker.partNumber ? [maker] : [];
  });

const correctLine = async (
  rfq: Rfq,
  line: RfqLineItem,
  field: TemplateField,
  value: unknown,
  user: AuthUser,
) => {
  const cleaned =
    field.key === "manufacturers"
      ? makersFrom(value)
      : field.isDefault
        ? String(value ?? "").trim()
        : cleanExtraFieldValue(field, value);
  if (field.key === "quantity") assertUsableQuantity(String(cleaned));
  if (field.key === "short_description" && !cleaned.length) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Description is required.", {
      code: "LINE_ITEM_DESCRIPTION_REQUIRED",
    });
  }
  const updated = await updateLineItem(
    rfq.id,
    line.id,
    withLineValue(line, field.key, cleaned),
  );
  if (!updated) throw fieldNotFound();
  return recordLineEdits(line, updated, user.sub);
};

const correctHeader = async (
  rfq: Rfq,
  key: string,
  value: unknown,
  user: AuthUser,
) => {
  const from = headerValue(rfq, key);
  const text = String(value ?? "").trim();
  if (hasOwnColumn(key)) {
    await updateRfqHeader(rfq.id, withHeaderValue(rfq, key, text));
  }
  if (!hasOwnColumn(key) || key in rfq.headerFields) {
    await mergeRfqHeaderFields(rfq.id, { [key]: text });
  }
  const saved = await findRfqById(rfq.id);
  const to = saved ? headerValue(saved, key) : text;
  if (from === to) return [];
  await markFieldCorrected({
    rfqId: rfq.id,
    lineItemId: null,
    key,
    value: to || null,
    userId: user.sub,
  });
  if (to) await closeClarification(rfq.id, null, key, user.sub);
  return [{ key, from: from || null, to: to || null }];
};

export const correctField = (
  rfq: Rfq,
  ref: FieldRef,
  value: unknown,
  user: AuthUser,
) =>
  withTransaction(async () => {
    assertReviewable(rfq);
    const [target] = await loadTargets(rfq, [ref]);
    if (!target) throw fieldNotFound();
    const changes = target.line
      ? await correctLine(rfq, target.line, target.field, value, user)
      : await correctHeader(rfq, ref.key, value, user);
    for (const { key, from, to } of changes) {
      await auditField(
        rfq.id,
        { ...ref, key },
        user,
        AUDIT_ACTIONS.FIELD_CORRECTED,
        { from, to },
      );
    }
  });

/** A questioned value has to be verified again before sourcing. */
export const requestClarification = (
  rfq: Rfq,
  ref: FieldRef,
  note: string,
  user: AuthUser,
) =>
  withTransaction(async () => {
    assertReviewable(rfq);
    await loadTargets(rfq, [ref]);
    const task = await openClarification({
      rfqId: rfq.id,
      lineItemId: ref.lineItemId,
      fieldKey: ref.key,
      note,
      userId: user.sub,
    });
    await reopenField(rfq.id, ref.lineItemId, ref.key);
    await recordAudit({
      actorId: user.sub,
      action: AUDIT_ACTIONS.CLARIFICATION_REQUESTED,
      entityType: AUDIT_ENTITIES.TASK,
      entityId: task.id,
      rfqId: rfq.id,
      data: { lineItemId: ref.lineItemId, fieldKey: ref.key, note },
    });
  });
