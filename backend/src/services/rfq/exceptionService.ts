import { withTransaction } from "../../db/_shared/index.js";
import { markFieldException } from "../../db/rfq/evidenceDb.js";
import { findRfqById, listActiveLineItems } from "../../db/rfq/rfqDb.js";
import { setSupplierMatchStatus } from "../../db/rfq/supplierMatchDb.js";
import { closeClarification } from "../../db/rfq/taskDb.js";
import type { ApprovalPayload, ApprovalTask } from "../../types/approvals.js";
import type { AuthUser } from "../../types/auth.js";
import type { Rfq } from "../../types/rfq.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { requestApproval } from "../approvals/approvalService.js";
import { fieldsForRfq } from "../templates/templateService.js";
import { lineFieldValues } from "./fieldEvidence.js";
import { rfqDocumentsLocked, SUPPLIER_MATCH_STATUSES } from "./rfqConstants.js";
import {
  assertInSourcing,
  auditSupplierChoice,
  loadSourcingFacts,
  refreshSourcing,
  supplierExceptionPayload,
  supplierExceptionSubject,
} from "./sourcingService.js";

/** Without these a supplier cannot quote, so nobody can waive them. */
const NEVER_WAIVED = ["quantity", "short_description"];

const fieldSubject = (lineItemId: number, key: string) => `field:${lineItemId}:${key}`;

/** Null when there is nothing left to waive. */
const fieldPayload = async (
  rfq: Rfq,
  lineItemId: number,
  key: string,
  justification: string,
): Promise<ApprovalPayload | null> => {
  const [lines, fields] = await Promise.all([listActiveLineItems(rfq.id), fieldsForRfq(rfq)]);
  const line = lines.find((row) => row.id === lineItemId);
  const field = fields.find((row) => row.key === key);
  if (!line || !field || lineFieldValues(line)[key]) return null;
  return {
    kind: "FIELD",
    lineItemId,
    item: line.customerItemNumber,
    description: line.description,
    fieldKey: key,
    fieldLabel: field.label,
    justification,
  };
};

export const requestSupplierException = (
  rfqId: number,
  input: { lineItemId: number; supplierId: number; reason: string },
  user: AuthUser,
) =>
  withTransaction(async () => {
    const facts = await loadSourcingFacts(rfqId);
    assertInSourcing(facts.rfq);
    const payload = supplierExceptionPayload(facts, input.lineItemId, input.supplierId, input.reason);
    if (!payload) {
      throw AppError(HTTP_STATUS.BAD_REQUEST, "This supplier is not blocked on this line.", {
        code: "EXCEPTION_NOT_NEEDED",
      });
    }
    return requestApproval({
      rfqId,
      scope: "EXCEPTION",
      subject: supplierExceptionSubject(input.lineItemId, input.supplierId),
      title: `Use blocked supplier ${String(payload.supplierName)} on ${facts.rfq.internalId}, line ${String(payload.item)}`,
      payload,
      facts: { categories: facts.categories.get(input.lineItemId) ?? [], value: null },
      user,
    });
  });

export const requestFieldException = (
  rfq: Rfq,
  input: { lineItemId: number; key: string; reason: string },
  user: AuthUser,
) =>
  withTransaction(async () => {
    if (rfqDocumentsLocked(rfq.status)) {
      throw AppError(HTTP_STATUS.BAD_REQUEST, "Fields cannot be reviewed after sourcing has started.", {
        code: "RFQ_FIELDS_LOCKED",
      });
    }
    if (NEVER_WAIVED.includes(input.key)) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        "A supplier cannot quote without this field, so it cannot be waived.",
        { code: "FIELD_NOT_WAIVABLE" },
      );
    }
    const payload = await fieldPayload(rfq, input.lineItemId, input.key, input.reason);
    if (!payload) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        "An exception is only for a field that is empty. Verify or correct this one instead.",
        { code: "EXCEPTION_NOT_NEEDED" },
      );
    }
    return requestApproval({
      rfqId: rfq.id,
      scope: "EXCEPTION",
      subject: fieldSubject(input.lineItemId, input.key),
      title: `Go on without ${String(payload.fieldLabel)} on ${rfq.internalId}, line ${String(payload.item)}`,
      payload,
      facts: { categories: [], value: null },
      user,
    });
  });

export const currentExceptionPayload = async (task: ApprovalTask) => {
  const { kind, lineItemId, supplierId, fieldKey, justification } = task.payload as {
    kind: string;
    lineItemId: number;
    supplierId: number;
    fieldKey: string;
    justification: string;
  };
  if (kind === "FIELD") {
    const rfq = await findRfqById(task.rfqId);
    if (!rfq || rfqDocumentsLocked(rfq.status)) return null;
    return fieldPayload(rfq, lineItemId, fieldKey, justification);
  }
  return supplierExceptionPayload(
    await loadSourcingFacts(task.rfqId),
    lineItemId,
    supplierId,
    justification,
  );
};

export const applyException = async (task: ApprovalTask, user: AuthUser) => {
  const payload = task.payload as {
    kind: string;
    lineItemId: number;
    supplierId: number;
    fieldKey: string;
  };
  if (payload.kind === "FIELD") {
    await markFieldException(task.rfqId, payload.lineItemId, payload.fieldKey);
    await closeClarification(task.rfqId, payload.lineItemId, payload.fieldKey, user.sub);
    return;
  }
  // The buyer asked for this supplier, so it is ticked as soon as it is allowed.
  await setSupplierMatchStatus(
    payload.lineItemId,
    payload.supplierId,
    SUPPLIER_MATCH_STATUSES.SELECTED,
  );
  await auditSupplierChoice(
    task.rfqId,
    { sub: task.requestedBy } as AuthUser,
    { supplierId: payload.supplierId, lineItemIds: [payload.lineItemId], selected: true, exceptionTaskId: task.id },
  );
  await refreshSourcing(task.rfqId, user.sub);
};
