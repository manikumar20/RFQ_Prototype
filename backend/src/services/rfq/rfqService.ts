import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  assignRfq as assignRfqRow,
  claimGroupMerge,
  clearRfqAssignee,
  commitRfqDrafts,
  deleteDocumentGroup,
  deleteDocumentLineItems,
  deleteLineItem as deleteLineItemRow,
  deleteRfq as deleteRfqRow,
  deleteRfqDocument as deleteRfqDocumentRow,
  failDocumentExtraction,
  failInterruptedExtractions,
  fillMissingRfqNumbers,
  findDocumentByHash,
  findRfqById,
  findRfqByRfqNoOrDocNo,
  findRfqDocument,
  insertEmailRfq,
  insertLineItem,
  insertRfq,
  insertRfqDocument,
  listActiveLineItems,
  listDocumentsByGroup,
  listInterruptedExtractions,
  listLineItems,
  listRfqDocuments,
  listRfqs as listRfqRows,
  loadRfqDetail,
  resetDocumentForRerun,
  resetGroupMerge,
  saveExtractionReport,
  setLineItemDocument,
  fillEmptyRfqColumn,
  type FillableRfqColumn,
  mergeRfqHeaderFields,
  setLineItemActive,
  setRfqTemplate as setRfqTemplateRow,
  supersedeLineItems,
  updateDocumentExtractionProgress,
  updateDocumentExtractionStatus,
  updateLineItem as updateLineItemRow,
  updateRfqHeader,
  updateRfqProductMatchingStatus,
  updateRfqSource,
  updateRfqStatus,
} from "../../db/rfq/rfqDb.js";
import { insertRfqActivity, noteRfqActivity } from "../../db/rfq/activityDb.js";
import { listFieldEvidence, saveReadEvidence } from "../../db/rfq/evidenceDb.js";
import {
  findRawEmailFile,
  insertSourceSnapshot,
  listSourceSnapshots,
} from "../../db/rfq/snapshotDb.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import { markFieldCorrected, markFieldVerified } from "../../db/rfq/evidenceDb.js";
import { closeClarification } from "../../db/rfq/taskDb.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES, type AuditAction } from "../../types/audit.js";
import {
  EVIDENCE_ORIGINS,
  type FieldSource,
  type SpecReview,
} from "../../types/evidence.js";
import { fileSha256, sha256, storedFilePath, storeFile, unlinkStoredFile } from "./documentFiles.js";
import { lineFieldValues, lineProblems } from "./fieldEvidence.js";
import {
  HEADER_FIELDS,
  HEADER_KEY_BY_INPUT,
  hasOwnColumn,
  headerValue,
} from "./headerFields.js";
import {
  isReviewed,
  keepReviewedValues,
  recordLineEdits,
  recordMergedLine,
  recordReadLine,
  recordSystemItemNumber,
  recordTypedLine,
} from "./lineEvidence.js";
import {
  assertNotBeingRead,
  assertUsableQuantity,
  buildSpecReview,
  correctField,
  linesNotReady,
  requestClarification,
  requestMissingFields,
  verifyFields,
  type FieldRef,
} from "./specReviewService.js";
import { emptyTokenUsage } from "./extractionTokens.js";
import { env } from "../../config/env.js";
import { findUserById } from "../../db/auth/authDb.js";
import type { AuthUser } from "../../types/auth.js";
import type {
  EmailRfqInput,
  ExtractedLineItem,
  LineItemInactiveReason,
  Rfq,
  RfqCreateResult,
  RfqDetail,
  RfqDocument,
  RfqHeaderInput,
  RfqLineItem,
  RfqLineItemInput,
  RfqListQuery,
  RfqListResult,
  RfqOutcomeStatus,
} from "../../types/rfq.js";
import { rfqDocumentUploadRoot } from "../../middleware/rfqDocumentUpload.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { isAdminRole, USER_ROLES } from "../auth/authConstants.js";
import {
  DOCUMENT_EXTRACTION_STATUSES,
  documentTypeFromFile,
  ENQUIRY_STATUSES,
  LINE_ITEM_INACTIVE_REASONS,
  PRODUCT_MATCH_STATUSES,
  PRODUCT_MATCHING_JOB_STATUSES,
  RFQ_ACTIVITY_TYPES,
  RFQ_SOURCES,
  RFQ_STATUSES,
  rfqDocumentsLocked,
  SUPPLIER_MATCH_STATUSES,
} from "./rfqConstants.js";
import { listEnquiriesForRfq, setSupplierMatchStatus } from "../../db/rfq/supplierMatchDb.js";
import { enquiryEmail } from "../mail/enquiryMailService.js";
import { pairLines } from "./linePairing.js";
import { cleanExtraFields } from "../templates/extraFieldValues.js";
import { extractRfqHeaderFields } from "./headerExtraction.js";
import { accessTokenForUser } from "../mail/mailService.js";
import { wakeOutbox } from "../mail/outboxWorker.js";
import {
  fieldsForRfq,
  missingRequiredFields,
  requireActiveTemplate,
  requireDefaultTemplate,
} from "../templates/templateService.js";
import {
  extractLineItemsFromFile,
  lineItemMatchKey,
  mergeLineItemFields,
} from "./lineItemExtraction.js";
import {
  confirmLineProductMatch,
  matchLineItemProducts,
  matchRfqLineProducts,
  rememberConfirmedMatch,
  type MatchContext,
} from "./productMatchService.js";
import { customerKeyFor } from "../../db/rfq/matchingDb.js";
import { splitMultiMakerLines } from "./lineSplitService.js";
import {
  addManualLineSupplier,
  matchLineSuppliers,
  matchRfqLineSuppliers,
  selectLineSupplier,
} from "./supplierMatchService.js";
import {
  buildSourcingView,
  editEnquiryTerms,
  prepareEnquiries,
  queueEnquiries,
  refreshAfterChange,
  stopSourcing,
  submitEnquiries,
} from "./enquiryService.js";
import { requestFieldException, requestSupplierException } from "./exceptionService.js";
import {
  assertInSourcing,
  assertNotBarred,
  auditSupplierChoice,
  loadSourcingFacts,
  submitShortlist,
} from "./sourcingService.js";
import type { EnquiryTerms, SourcingView } from "../../types/sourcing.js";
import { listEnquiryVersions } from "../../db/rfq/enquiryVersionDb.js";
import { createSupplier } from "../suppliers/supplierService.js";
import { linkProductSupplier } from "../../db/products/productDb.js";
import {
  MASTER_STATUSES,
  SUPPLIER_APPROVAL_STATUSES,
  type Supplier,
  type SupplierInput,
} from "../../types/masters.js";
import { PG_ERROR_CODES, withTransaction } from "../../db/_shared/index.js";

const assertCanViewRfq = (rfq: Rfq, user: AuthUser) => {
  if (isAdminRole(user.role)) return;
  if (rfq.assignedUserId === user.sub) return;
  throw AppError(HTTP_STATUS.FORBIDDEN, "You do not have access to this RFQ.", {
    code: "FORBIDDEN",
  });
};

const requireRfq = async (rfqId: number): Promise<Rfq> => {
  const rfq = await findRfqById(rfqId);
  if (!rfq) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "RFQ not found.", {
      code: "RFQ_NOT_FOUND",
    });
  }
  return rfq;
};

export const requireAccessibleRfq = async (rfqId: number, user: AuthUser) => {
  const rfq = await requireRfq(rfqId);
  assertCanViewRfq(rfq, user);
  return rfq;
};

const requireDetail = async (rfqId: number): Promise<RfqDetail> => {
  const detail = await loadRfqDetail(rfqId);
  if (!detail) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "RFQ not found.", {
      code: "RFQ_NOT_FOUND",
    });
  }
  const [fields, sources] = await Promise.all([
    fieldsForRfq(detail),
    listSourceSnapshots(rfqId),
  ]);
  return {
    ...detail,
    sources,
    lineItems: detail.lineItems.map((line) => ({
      ...line,
      problems: line.isActive ? lineProblems(line) : [],
      missingRequiredFields: line.isActive
        ? missingRequiredFields(line, fields)
        : [],
    })),
  };
};

/** Customer used to remember material codes across this customer's RFQs. */
const matchContextFor = (rfq: Rfq): MatchContext => ({
  customerKey: customerKeyFor(
    rfq.customer || textValue(rfq.headerFields.customer_name),
  ),
  // An RFQ without a stored template only has default fields: no match roles.
  fields: rfq.templateFields,
});

/** Before the first upload, freeze the Default template onto the RFQ. */
export const ensureRfqTemplate = async (rfq: Rfq) => {
  if (rfq.templateFields.length) return;
  const template = await requireDefaultTemplate();
  await setRfqTemplateRow(rfq.id, template.id, template.fields);
};

/** Template fields for an RFQ's extraction runs. */
const templateFieldsFor = async (rfqId: number) => {
  const rfq = await findRfqById(rfqId);
  return rfq ? fieldsForRfq(rfq) : [];
};

export const listRfqsForUser = async (
  query: RfqListQuery,
  user: AuthUser,
): Promise<RfqListResult> => {
  if (!isAdminRole(user.role)) {
    if (query.view && query.view !== "assigned") {
      throw AppError(HTTP_STATUS.FORBIDDEN, "Admin access required.", {
        code: "FORBIDDEN",
      });
    }
    return listRfqRows({ ...query, view: "assigned" }, user.sub);
  }

  return listRfqRows(query, user.sub);
};

const lineNeedsSupplierMatch = (item: RfqLineItem) =>
  (item.productMatches ?? []).some((match) => match.productId) &&
  !(item.supplierMatches ?? []).length;

const ensureRfqSupplierMatches = async (rfqId: number): Promise<boolean> => {
  const rfq = await findRfqById(rfqId);
  if (!rfq) return false;
  if (rfq.productMatchingStatus !== PRODUCT_MATCHING_JOB_STATUSES.COMPLETED) {
    return false;
  }
  if (
    rfq.status !== RFQ_STATUSES.SUPPLIER_IDENTIFICATION &&
    rfq.status !== RFQ_STATUSES.SUPPLIER_ENQUIRY
  ) {
    return false;
  }
  const items = await listActiveLineItems(rfqId);
  if (!items.some(lineNeedsSupplierMatch)) return false;
  await matchRfqLineSuppliers(items, rfq.templateFields);
  await refreshAfterChange(rfqId, null);
  return true;
};

export const getRfqForUser = async (
  rfqId: number,
  user: AuthUser,
): Promise<RfqDetail> => {
  const detail = await requireDetail(rfqId);
  assertCanViewRfq(detail, user);
  if (await ensureRfqSupplierMatches(rfqId)) {
    return requireDetail(rfqId);
  }
  const missing = detail.lineItems.some(
    (item) => !item.customerItemNumber.trim(),
  );
  if (!missing) return detail;
  await fillMissingItemNumbers(rfqId);
  return requireDetail(rfqId);
};

const uniqueNumberConflict = (error: unknown) => {
  if (!(error instanceof Error) || !("code" in error)) return undefined;
  const pgError = error as {
    code?: string;
    constraint?: string;
    detail?: string;
  };
  if (pgError.code !== PG_ERROR_CODES.UNIQUE_VIOLATION) return undefined;
  const haystack =
    `${pgError.constraint ?? ""} ${pgError.detail ?? ""}`.toLowerCase();
  if (haystack.includes("doc_number")) {
    return AppError(HTTP_STATUS.CONFLICT, "DOC No. already exists.", {
      code: "DOC_NO_NOT_UNIQUE",
    });
  }
  if (haystack.includes("customer_rfq_number")) {
    return AppError(HTTP_STATUS.CONFLICT, "RFQ No. already exists.", {
      code: "RFQ_NO_NOT_UNIQUE",
    });
  }
  return AppError(HTTP_STATUS.CONFLICT, "RFQ No. and DOC No. must be unique.", {
    code: "RFQ_NUMBER_NOT_UNIQUE",
  });
};

const saveRfqOrThrowUnique = async <T>(run: () => Promise<T>): Promise<T> => {
  try {
    // A savepoint, so a clash can be handled inside a larger transaction.
    return await withTransaction(run);
  } catch (error) {
    const conflict = uniqueNumberConflict(error);
    if (conflict) throw conflict;
    throw error;
  }
};

const reuseExistingRfq = async (
  customerRfqNumber: string,
  docNumber: string,
): Promise<RfqDetail | undefined> => {
  const existing = await findRfqByRfqNoOrDocNo(customerRfqNumber, docNumber);
  if (!existing) return undefined;
  try {
    await withTransaction(() =>
      fillMissingRfqNumbers(existing.id, customerRfqNumber, docNumber),
    );
  } catch (error) {
    if (!uniqueNumberConflict(error)) throw error;
  }
  return requireDetail(existing.id);
};

const audit = (
  rfqId: number,
  action: AuditAction,
  actorId: number | null,
  data: Record<string, unknown> = {},
) =>
  recordAudit({
    actorId,
    action,
    entityType: AUDIT_ENTITIES.RFQ,
    entityId: rfqId,
    rfqId,
    data,
  });

/** The form as typed is the original source of a manual RFQ. */
const recordManualSource = async (
  rfq: Rfq,
  input: RfqHeaderInput,
  user: AuthUser,
) => {
  const form = JSON.stringify(input);
  const snapshotId = await insertSourceSnapshot({
    rfqId: rfq.id,
    relation: "ORIGINAL",
    source: RFQ_SOURCES.MANUAL,
    rawReference: String(rfq.id),
    hash: sha256(form),
    bodyText: form,
    bodyHash: sha256(form),
  });
  await audit(rfq.id, AUDIT_ACTIONS.RFQ_SOURCE_CAPTURED, user.sub, { snapshotId });
  for (const { key } of HEADER_FIELDS) {
    const value = headerValue(rfq, key);
    if (!value) continue;
    await markFieldVerified({
      rfqId: rfq.id,
      lineItemId: null,
      key,
      value,
      userId: user.sub,
      origin: EVIDENCE_ORIGINS.MANUAL,
    });
  }
};

/** Evidence for the header fields an email filled in. */
export const recordEmailHeader = async (rfq: Rfq, sources: FieldSource[]) => {
  const bySource = new Map(
    sources.map((source) => [
      HEADER_KEY_BY_INPUT[source.key as keyof RfqHeaderInput],
      source,
    ]),
  );
  await saveReadEvidence(
    rfq.id,
    null,
    HEADER_FIELDS.flatMap(({ key }) => {
      const source = bySource.get(key);
      const value = headerValue(rfq, key);
      return source && value
        ? [{ ...source, key, value, documentId: null, documentVersion: null }]
        : [];
    }),
  );
};

export const createRfqForm = async (
  input: RfqHeaderInput,
  user: AuthUser,
): Promise<RfqCreateResult> => {
  if (!input.customerRfqNumber.trim() && !input.docNumber.trim()) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "RFQ No. or DOC No. is required.", {
      code: "RFQ_NUMBER_REQUIRED",
    });
  }

  const reused = await reuseExistingRfq(
    input.customerRfqNumber,
    input.docNumber,
  );
  if (reused) return { created: false, rfq: reused };

  try {
    const rfq = await withTransaction(async () => {
      const created = await insertRfq(input, user.sub);
      await recordManualSource(created, input, user);
      return created;
    });
    return {
      created: true,
      rfq: {
        ...rfq,
        lineItems: [],
        documents: [],
        enquiries: [],
        statusHistory: [],
      },
    };
  } catch (error) {
    const reusedAfterConflict = await reuseExistingRfq(
      input.customerRfqNumber,
      input.docNumber,
    );
    if (reusedAfterConflict)
      return { created: false, rfq: reusedAfterConflict };
    const conflict = uniqueNumberConflict(error);
    if (conflict) throw conflict;
    throw error;
  }
};

export const ensureEmailRfq = async (
  input: EmailRfqInput,
): Promise<RfqCreateResult> => {
  const rfqNo = input.customerRfqNumber.trim();
  const docNo = input.docNumber.trim();
  if (!rfqNo && !docNo) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "RFQ No. or DOC No. is required.", {
      code: "RFQ_NUMBER_REQUIRED",
    });
  }

  const reused = await reuseExistingRfq(rfqNo, docNo);
  if (reused) return { created: false, rfq: reused };

  try {
    const rfq = await withTransaction(() => insertEmailRfq(input));
    return {
      created: true,
      rfq: {
        ...rfq,
        lineItems: [],
        documents: [],
        enquiries: [],
        statusHistory: [],
      },
    };
  } catch (error) {
    const reusedAfterConflict = await reuseExistingRfq(
      input.customerRfqNumber,
      input.docNumber,
    );
    if (reusedAfterConflict)
      return { created: false, rfq: reusedAfterConflict };
    const conflict = uniqueNumberConflict(error);
    if (conflict) throw conflict;
    throw error;
  }
};

export const assertRfqOpen = (rfq: Rfq) => {
  if (
    rfq.status === RFQ_STATUSES.COMPLETED ||
    rfq.status === RFQ_STATUSES.CLOSED
  ) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "This RFQ is finished and cannot be changed.",
      { code: "RFQ_FINISHED" },
    );
  }
};

const recordHeaderEdits = async (before: Rfq, after: Rfq, user: AuthUser) => {
  const changes = HEADER_FIELDS.map(({ key }) => ({
    key,
    from: headerValue(before, key) || null,
    to: headerValue(after, key) || null,
  })).filter(({ from, to }) => from !== to);
  if (!changes.length) return;
  for (const { key, to } of changes) {
    await markFieldCorrected({
      rfqId: after.id,
      lineItemId: null,
      key,
      value: to,
      userId: user.sub,
    });
    if (to) await closeClarification(after.id, null, key, user.sub);
  }
  await audit(after.id, AUDIT_ACTIONS.RFQ_HEADER_UPDATED, user.sub, { changes });
};

export const updateRfqForm = async (
  rfqId: number,
  input: RfqHeaderInput,
  user: AuthUser,
): Promise<RfqDetail> => {
  const before = await requireAccessibleRfq(rfqId, user);
  assertRfqOpen(before);
  if (!input.buyerEmail.trim()) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Buyer email is required.", {
      code: "BUYER_EMAIL_REQUIRED",
    });
  }
  const updated = await saveRfqOrThrowUnique(async () => {
    const saved = await updateRfqHeader(rfqId, input);
    if (saved) await recordHeaderEdits(before, saved, user);
    return saved;
  });
  if (!updated) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "RFQ not found.", {
      code: "RFQ_NOT_FOUND",
    });
  }
  await commitRfqDrafts(rfqId);
  return requireDetail(rfqId);
};

export const setRfqOutcome = async (
  rfqId: number,
  status: RfqOutcomeStatus,
  user: AuthUser,
): Promise<RfqDetail> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  assertRfqOpen(rfq);
  if (
    status === RFQ_STATUSES.COMPLETED &&
    rfq.status !== RFQ_STATUSES.QUOTE_SUBMITTED
  ) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "An RFQ can be completed only after the quote is submitted.",
      { code: "RFQ_NOT_READY" },
    );
  }
  await withTransaction(async () => {
    await stopSourcing(rfqId, "The RFQ was closed.", user);
    await updateRfqStatus(rfqId, status, user.sub);
  });
  return requireDetail(rfqId);
};

export const assignRfqsToUser = async (
  rfqIds: number[],
  assignedUserId: number,
  assignedBy: number,
): Promise<{ assigned: number }> => {
  const uniqueIds = [...new Set(rfqIds)];
  for (const rfqId of uniqueIds) {
    await assignRfqToUser(rfqId, assignedUserId, assignedBy);
  }
  return { assigned: uniqueIds.length };
};

export const assignRfqToUser = async (
  rfqId: number,
  assignedUserId: number | null,
  assignedBy: number,
): Promise<RfqDetail> => {
  const rfq = await requireRfq(rfqId);
  assertRfqOpen(rfq);

  if (assignedUserId === null) {
    if (
      rfq.status !== RFQ_STATUSES.NEW &&
      rfq.status !== RFQ_STATUSES.UNASSIGNED &&
      rfq.status !== RFQ_STATUSES.ASSIGNED &&
      rfq.status !== RFQ_STATUSES.EXTRACTION
    ) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        "Select another user. This RFQ cannot be left unassigned after extraction.",
        { code: "ASSIGNEE_REQUIRED" },
      );
    }
    const cleared = await clearRfqAssignee(rfqId, assignedBy);
    if (!cleared) {
      throw AppError(HTTP_STATUS.NOT_FOUND, "RFQ not found.", {
        code: "RFQ_NOT_FOUND",
      });
    }
    return requireDetail(rfqId);
  }

  const assignee = await findUserById(assignedUserId);
  if (!assignee) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Select a user.", {
      code: "USER_NOT_FOUND",
    });
  }
  if (assignee.role !== USER_ROLES.USER) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "RFQs can only be assigned to users.",
      { code: "INVALID_ASSIGNEE" },
    );
  }

  const updated = await assignRfqRow(rfqId, assignedUserId, assignedBy);
  if (!updated) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "RFQ not found.", {
      code: "RFQ_NOT_FOUND",
    });
  }
  return requireDetail(rfqId);
};

const nextUnusedItemNumber = (used: string[]) => {
  const taken = new Set(used.map((value) => value.trim()).filter(Boolean));
  let n = 1;
  while (taken.has(String(n))) n += 1;
  return String(n);
};

const requireSavedLineItem = (input: RfqLineItemInput) => {
  if (!input.description.trim()) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Description is required.", {
      code: "LINE_ITEM_DESCRIPTION_REQUIRED",
    });
  }
  if (!input.quantity.trim()) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Quantity is required.", {
      code: "LINE_ITEM_QUANTITY_REQUIRED",
    });
  }
};

const toLineItemInput = (item: RfqLineItem): RfqLineItemInput => ({
  customerItemNumber: item.customerItemNumber,
  description: item.description,
  productName: item.productName,
  manufacturers: item.manufacturers ?? [],
  manufacturer: item.manufacturer,
  partNumber: item.partNumber,
  quantity: item.quantity,
  unitOfMeasure: item.unitOfMeasure,
  currency: item.currency,
  technicalSpecification: item.technicalSpecification,
  extraFields: item.extraFields,
});

const withItemNumber = async (
  rfqId: number,
  input: RfqLineItemInput,
  excludeId?: number,
): Promise<RfqLineItemInput> => {
  if (input.customerItemNumber.trim()) return input;
  const existing = await listLineItems(rfqId);
  const used = existing
    .filter((item) => item.id !== excludeId)
    .map((item) => item.customerItemNumber);
  return {
    ...input,
    customerItemNumber: nextUnusedItemNumber(used),
  };
};

const fillMissingItemNumbers = async (rfqId: number, invent = false) => {
  const existing = await listLineItems(rfqId);
  const used = existing
    .map((item) => item.customerItemNumber.trim())
    .filter(Boolean);
  for (const item of existing) {
    if (item.customerItemNumber.trim()) continue;
    const next = invent ? nextUnusedItemNumber(used) : "";
    if (!next) continue;
    used.push(next);
    const numbered = await updateLineItemRow(rfqId, item.id, {
      ...toLineItemInput(item),
      customerItemNumber: next,
    });
    if (numbered) await recordSystemItemNumber(numbered);
  }
};

/** Keep only the RFQ template's optional fields, cleaned by data type. */
const withCleanExtraFields = async (
  rfq: Rfq,
  input: RfqLineItemInput,
): Promise<RfqLineItemInput> => {
  if (!input.extraFields) return input;
  return {
    ...input,
    extraFields: cleanExtraFields(await fieldsForRfq(rfq), input.extraFields),
  };
};

const auditLine = (
  line: Pick<RfqLineItem, "id" | "rfqId" | "customerItemNumber">,
  action: AuditAction,
  user: AuthUser,
  data: Record<string, unknown> = {},
) =>
  recordAudit({
    actorId: user.sub,
    action,
    entityType: AUDIT_ENTITIES.LINE_ITEM,
    entityId: line.id,
    rfqId: line.rfqId,
    data: { customerItemNumber: line.customerItemNumber, ...data },
  });

/**
 * A line may change until it is in a sent enquiry; after that suppliers are
 * quoting on it. Lines of a document that is being read are locked too.
 */
const requireChangeableLine = async (rfq: Rfq, lineItemId: number) => {
  if (rfqDocumentsLocked(rfq.status) && !inSupplierStage(rfq)) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Line items cannot be changed after enquiries are sent.",
      { code: "RFQ_LINE_ITEMS_LOCKED" },
    );
  }
  const detail = await requireDetail(rfq.id);
  const line = detail.lineItems.find((row) => row.id === lineItemId);
  if (!line) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Line item not found.", {
      code: "LINE_ITEM_NOT_FOUND",
    });
  }
  const optionIds = new Set(
    detail.lineItems
      .filter((row) => row.id === lineItemId || row.parentLineId === lineItemId)
      .map((row) => row.id),
  );
  if (
    detail.enquiries.some(
      (enquiry) =>
        enquiry.status === ENQUIRY_STATUSES.SENT &&
        enquiry.items.some((item) => optionIds.has(item.lineItemId)),
    )
  ) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "This line was already sent to a supplier.",
      { code: "LINE_ITEM_ALREADY_SENT" },
    );
  }
  assertNotBeingRead(line, detail.documents);
  return { detail, line, optionIds };
};

const inSupplierStage = (rfq: Rfq) =>
  rfq.status === RFQ_STATUSES.SUPPLIER_IDENTIFICATION ||
  rfq.status === RFQ_STATUSES.SUPPLIER_ENQUIRY;

const WAITING_FOR_LINES: string[] = [
  RFQ_STATUSES.NEW,
  RFQ_STATUSES.UNASSIGNED,
  RFQ_STATUSES.ASSIGNED,
];

export const addLineItem = async (
  rfqId: number,
  input: RfqLineItemInput,
  user: AuthUser,
): Promise<RfqLineItem> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  if (rfqDocumentsLocked(rfq.status)) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Line items cannot be added after matching has initiated.",
      { code: "RFQ_LINE_ITEMS_LOCKED" },
    );
  }
  requireSavedLineItem(input);
  const cleaned = await withCleanExtraFields(rfq, input);
  const created = await withTransaction(async () => {
    await ensureRfqTemplate(rfq);
    const line = await insertLineItem(rfqId, await withItemNumber(rfqId, cleaned));
    // Typed lines need no reading, so an RFQ without documents goes to review.
    if (WAITING_FOR_LINES.includes(rfq.status)) {
      await updateRfqStatus(rfqId, RFQ_STATUSES.REVIEW, user.sub);
    }
    await recordTypedLine(line, user.sub);
    await auditLine(line, AUDIT_ACTIONS.LINE_ADDED, user, {
      values: lineFieldValues(line),
    });
    return line;
  });
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "line_item_added",
      data: {
        lineItemId: created.id,
        customerItemNumber: created.customerItemNumber,
        quantity: created.quantity,
        unitOfMeasure: created.unitOfMeasure,
      },
      createdBy: user.sub,
    });
  } catch {
    // non-fatal
  }
  return created;
};

export const saveLineItem = async (
  rfqId: number,
  lineItemId: number,
  input: RfqLineItemInput,
  user: AuthUser,
): Promise<RfqLineItem> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  requireSavedLineItem(input);
  const { line } = await requireChangeableLine(rfq, lineItemId);
  const cleaned = await withCleanExtraFields(rfq, input);
  const updated = await withTransaction(async () => {
    const saved = await updateLineItemRow(
      rfqId,
      lineItemId,
      await withItemNumber(rfqId, cleaned, lineItemId),
    );
    if (!saved) {
      throw AppError(HTTP_STATUS.NOT_FOUND, "Line item not found.", {
        code: "LINE_ITEM_NOT_FOUND",
      });
    }
    if (rfqDocumentsLocked(rfq.status)) {
      assertUsableQuantity(saved.quantity);
      const [blocked] = linesNotReady(
        [saved],
        await fieldsForRfq(rfq),
        await listFieldEvidence(rfqId),
      );
      if (blocked?.missing.length) {
        throw AppError(
          HTTP_STATUS.BAD_REQUEST,
          `${blocked.missing.join(", ")} cannot be empty once sourcing has started.`,
          { code: "REQUIRED_FIELDS_MISSING" },
        );
      }
    }
    for (const change of await recordLineEdits(line, saved, user.sub)) {
      await auditLine(saved, AUDIT_ACTIONS.FIELD_CORRECTED, user, change);
    }
    if (inSupplierStage(rfq)) await refreshAfterChange(rfqId, user.sub);
    return saved;
  });
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "line_item_updated",
      data: {
        lineItemId: updated.id,
        customerItemNumber: updated.customerItemNumber,
        quantity: updated.quantity,
        unitOfMeasure: updated.unitOfMeasure,
      },
      createdBy: user.sub,
    });
  } catch {
    // non-fatal
  }
  return updated;
};

export const removeLineItem = async (
  rfqId: number,
  lineItemId: number,
  user: AuthUser,
): Promise<void> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  const { line } = await requireChangeableLine(rfq, lineItemId);
  await withTransaction(async () => {
    await deleteLineItemRow(rfqId, lineItemId);
    await auditLine(line, AUDIT_ACTIONS.LINE_DELETED, user, {
      values: lineFieldValues(line),
    });
    if (inSupplierStage(rfq)) await refreshAfterChange(rfqId, user.sub);
  });
  await revertEmptyRfq(rfqId);
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "line_item_deleted",
      data: { lineItemId },
      createdBy: user.sub,
    });
  } catch {
    // non-fatal
  }
};

const USER_INACTIVE_REASONS: LineItemInactiveReason[] = [
  LINE_ITEM_INACTIVE_REASONS.DUPLICATE,
  LINE_ITEM_INACTIVE_REASONS.NO_BID,
  LINE_ITEM_INACTIVE_REASONS.CUSTOMER_SUPPLIED,
  LINE_ITEM_INACTIVE_REASONS.MANUAL,
];

/**
 * Switch a line (and its split options) active or inactive.
 * Allowed until the line is in a sent enquiry. During supplier matching the
 * draft enquiries are rebuilt; a reactivated line is matched first.
 */
export const setRfqLineItemActive = async (
  rfqId: number,
  lineItemId: number,
  input: { isActive: boolean; reason?: string },
  user: AuthUser,
): Promise<RfqDetail> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  const { detail, line, optionIds } = await requireChangeableLine(
    rfq,
    lineItemId,
  );
  // Past the gate, a reactivated line has to pass it too.
  if (input.isActive && inSupplierStage(rfq)) {
    const [blocked] = linesNotReady(
      detail.lineItems.filter((row) => optionIds.has(row.id)),
      await fieldsForRfq(rfq),
      await listFieldEvidence(rfqId),
    );
    if (blocked) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        `Line ${line.customerItemNumber} has mandatory fields that were not verified: ${[...blocked.missing, ...blocked.unverified].join(", ")}.`,
        { code: "REQUIRED_FIELDS_UNVERIFIED" },
      );
    }
  }

  const reason = (input.reason ?? "").trim().toUpperCase();
  const inactiveReason = input.isActive
    ? ""
    : USER_INACTIVE_REASONS.find((value) => value === reason) ??
      LINE_ITEM_INACTIVE_REASONS.MANUAL;
  const changed = await withTransaction(async () => {
    const count = await setLineItemActive(
      rfqId,
      lineItemId,
      input.isActive,
      inactiveReason,
      user.sub,
    );
    if (count) {
      await auditLine(
        line,
        input.isActive
          ? AUDIT_ACTIONS.LINE_ACTIVATED
          : AUDIT_ACTIONS.LINE_DEACTIVATED,
        user,
        { reason: inactiveReason },
      );
    }
    return count;
  });
  if (!changed) return detail;

  try {
    await insertRfqActivity({
      rfqId,
      eventType: input.isActive ? "line_item_activated" : "line_item_deactivated",
      data: {
        lineItemId,
        customerItemNumber: line.customerItemNumber,
        reason: inactiveReason,
        count: changed,
      },
      createdBy: user.sub,
    });
  } catch {
    // non-fatal
  }

  if (
    inSupplierStage(rfq) &&
    rfq.productMatchingStatus === PRODUCT_MATCHING_JOB_STATUSES.COMPLETED
  ) {
    if (input.isActive) {
      const reactivated = (await listActiveLineItems(rfqId)).filter((row) =>
        optionIds.has(row.id),
      );
      for (const row of reactivated) {
        const productMatches = await matchLineItemProducts(
          row,
          matchContextFor(rfq),
        );
        await matchLineSuppliers({ ...row, productMatches }, rfq.templateFields);
      }
    }
    await refreshAfterChange(rfqId, user.sub);
  }
  return requireDetail(rfqId);
};

export const removeRfq = async (
  rfqId: number,
  user: AuthUser,
): Promise<void> => {
  const rfq = await requireRfq(rfqId);
  const documents = await listRfqDocuments(rfqId);
  const deleted = await withTransaction(async () => {
    await stopSourcing(rfqId, "The RFQ was deleted.", user);
    await audit(rfqId, AUDIT_ACTIONS.RFQ_DELETED, user.sub, {
      internalId: rfq.internalId,
      customerRfqNumber: rfq.customerRfqNumber,
      status: rfq.status,
    });
    return deleteRfqRow(rfqId);
  });
  if (!deleted) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "RFQ not found.", {
      code: "RFQ_NOT_FOUND",
    });
  }
  for (const document of documents) {
    await unlinkStoredFile(path.join(rfqDocumentUploadRoot, document.storedName));
  }
};

const rowMatchKey = (item: {
  customerItemNumber: string;
  description: string;
  manufacturer: string;
  partNumber: string;
}) => lineItemMatchKey({ ...item, customerItemNumber: "" });

const persistExtractedLines = (
  rfqId: number,
  documentId: number,
  items: ExtractedLineItem[],
) => withTransaction(() => saveExtractedLines(rfqId, documentId, items));

const saveExtractedLines = async (
  rfqId: number,
  documentId: number,
  items: ExtractedLineItem[],
) => {
  const existingDoc = await findRfqDocument(rfqId, documentId);
  if (!existingDoc) return;

  const existing = await listLineItems(rfqId);
  const fromThisDoc = existing.filter(
    (item) => item.sourceDocumentId === documentId,
  );
  const byKey = new Map(
    fromThisDoc.map((item) => [lineItemMatchKey(item), item]),
  );
  const byRow = new Map(fromThisDoc.map((item) => [rowMatchKey(item), item]));
  const used = existing.map((item) => item.customerItemNumber);

  const remember = (item: RfqLineItem) => {
    byKey.set(lineItemMatchKey(item), item);
    byRow.set(rowMatchKey(item), item);
  };

  for (const item of items) {
    const found = item.customerItemNumber.trim()
      ? byKey.get(lineItemMatchKey(item))
      : byRow.get(rowMatchKey(item));
    if (found) {
      const evidence = await listFieldEvidence(rfqId, [found.id]);
      const merged = keepReviewedValues(
        found,
        mergeLineItemFields(found, item),
        evidence,
      );
      if (!merged.customerItemNumber.trim()) {
        merged.customerItemNumber = nextUnusedItemNumber(used);
        used.push(merged.customerItemNumber);
      } else if (!used.includes(merged.customerItemNumber)) {
        used.push(merged.customerItemNumber);
      }
      const changed =
        merged.quantity !== found.quantity ||
        merged.unitOfMeasure !== found.unitOfMeasure ||
        merged.manufacturer !== found.manufacturer ||
        JSON.stringify(merged.manufacturers ?? []) !==
          JSON.stringify(found.manufacturers ?? []) ||
        merged.partNumber !== found.partNumber ||
        merged.currency !== found.currency ||
        merged.technicalSpecification !== found.technicalSpecification ||
        merged.description !== found.description ||
        merged.productName !== found.productName ||
        JSON.stringify(merged.extraFields ?? {}) !==
          JSON.stringify(found.extraFields ?? {}) ||
        merged.customerItemNumber !== found.customerItemNumber;
      if (!changed) continue;
      const updated = await updateLineItemRow(rfqId, found.id, merged);
      if (updated) {
        remember(updated);
        await recordReadLine(updated, item, existingDoc, evidence);
      }
      continue;
    }
    const numbered = item.customerItemNumber.trim()
      ? item
      : {
          ...item,
          customerItemNumber: nextUnusedItemNumber(used),
        };
    if (numbered.customerItemNumber) used.push(numbered.customerItemNumber);
    const created = await insertLineItem(rfqId, numbered, false, documentId);
    remember(created);
    await recordReadLine(created, item, existingDoc, []);
  }
};

/**
 * With no documents and no line items left there is nothing to review, so
 * the RFQ goes back to Assigned (Unassigned without an assignee).
 */
const revertEmptyRfq = async (rfqId: number): Promise<boolean> => {
  const [rfq, documents, lines] = await Promise.all([
    findRfqById(rfqId),
    listRfqDocuments(rfqId),
    listLineItems(rfqId),
  ]);
  if (!rfq || documents.length || lines.length) return false;
  if (
    rfq.status === RFQ_STATUSES.REVIEW ||
    rfq.status === RFQ_STATUSES.EXTRACTION
  ) {
    await updateRfqStatus(
      rfqId,
      rfq.assignedUserId ? RFQ_STATUSES.ASSIGNED : RFQ_STATUSES.UNASSIGNED,
    );
  }
  return true;
};

const refreshRfqAfterDocuments = async (rfqId: number) => {
  if (await revertEmptyRfq(rfqId)) return;
  const documents = await listRfqDocuments(rfqId);
  const extracting = documents.some(
    (doc) =>
      doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.RUNNING ||
      doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.PENDING,
  );
  if (extracting) {
    await updateRfqStatus(rfqId, RFQ_STATUSES.EXTRACTION);
    await updateRfqProductMatchingStatus(
      rfqId,
      PRODUCT_MATCHING_JOB_STATUSES.NONE,
    );
    return;
  }
  const rfq = await findRfqById(rfqId);
  if (!rfq) return;
  if (
    rfq.status === RFQ_STATUSES.EXTRACTION ||
    rfq.status === RFQ_STATUSES.ASSIGNED ||
    rfq.status === RFQ_STATUSES.UNASSIGNED ||
    rfq.status === RFQ_STATUSES.NEW
  ) {
    await updateRfqStatus(rfqId, RFQ_STATUSES.REVIEW);
  }
};


/**
 * Newest document wins: when this document's lines repeat lines from
 * another completed document, the line from the older document goes inactive.
 * Runs in both directions so completion order does not matter.
 */
const supersedeForDocument = async (rfqId: number, documentId: number) => {
  const [lines, documents] = await Promise.all([
    listLineItems(rfqId),
    listRfqDocuments(rfqId),
  ]);
  const completed = new Set(
    documents
      .filter(
        (doc) =>
          doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.COMPLETED,
      )
      .map((doc) => doc.id),
  );
  const candidates = lines.filter(
    (line) =>
      line.isActive &&
      !line.isDraft &&
      line.parentLineId === null &&
      line.sourceDocumentId !== null &&
      completed.has(line.sourceDocumentId),
  );
  const own = candidates.filter((line) => line.sourceDocumentId === documentId);
  if (!own.length) return 0;
  const older = candidates.filter(
    (line) => (line.sourceDocumentId ?? 0) < documentId,
  );
  const newer = candidates.filter(
    (line) => (line.sourceDocumentId ?? 0) > documentId,
  );
  const toPairs = (incoming: RfqLineItem[], existing: RfqLineItem[]) =>
    pairLines(incoming, existing).flatMap((pair) => {
      const oldLine = existing[pair.oldIndex];
      const newLine = incoming[pair.newIndex];
      return oldLine && newLine
        ? [{ oldLineId: oldLine.id, newLineId: newLine.id }]
        : [];
    });
  const count = await supersedeLineItems(rfqId, [
    ...toPairs(own, older),
    ...toPairs(newer, own),
  ]);
  if (count) {
    await noteRfqActivity(
      rfqId,
      RFQ_ACTIVITY_TYPES.LINE_ITEMS_SUPERSEDED,
      String(count),
      null,
      null,
      { documentId, count },
    );
  }
  return count;
};

const textValue = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Only a well-formed address fills Buyer Email; anything else stays in header_fields. */
const buyerEmailValue = (value: unknown) => {
  const text = textValue(value);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ? text : "";
};

/**
 * Read RFQ-level fields from a finished document, store them, and fill any
 * empty header boxes. Never fails the document: a failure is a warning on it.
 */
const applyHeaderFields = async (
  rfqId: number,
  document: RfqDocument,
  file: { path: string; originalName: string },
): Promise<string[]> => {
  const documentId = document.id;
  try {
    const { fields, sources, usage } = await extractRfqHeaderFields(
      file.path,
      file.originalName,
      rfqId,
    );
    if (usage.inputTokens || usage.outputTokens) {
      await noteRfqActivity(
        rfqId,
        RFQ_ACTIVITY_TYPES.DOCUMENT_HEADER_EXTRACTED,
        file.originalName,
        null,
        usage,
        { documentId, fields: Object.keys(fields) },
      );
    }
    if (!Object.keys(fields).length) return [];
    const reviewed = new Set(
      (await listFieldEvidence(rfqId))
        .filter((row) => row.lineItemId === null && isReviewed(row))
        .map((row) => row.key),
    );
    await mergeRfqHeaderFields(
      rfqId,
      Object.fromEntries(
        Object.entries(fields).filter(([key]) => !reviewed.has(key)),
      ),
    );

    const closing = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(
      textValue(fields.closing_datetime),
    );
    const fills: [FillableRfqColumn, string][] = [
      ["customer_rfq_number", textValue(fields.rfq_number)],
      ["customer_name", textValue(fields.customer_name)],
      ["buyer_email", buyerEmailValue(fields.buyer_email)],
      ["delivery_location", textValue(fields.delivery_location)],
      ["closing_date", closing?.[1] ?? ""],
      ["closing_time", closing?.[2] ?? ""],
    ];
    for (const [column, value] of fills) {
      if (!value) continue;
      try {
        await withTransaction(() => fillEmptyRfqColumn(rfqId, column, value));
      } catch (error) {
        // An RFQ number already used by another RFQ stays only in header_fields.
        console.warn(`Header fill skipped for ${column}.`, (error as Error).message);
      }
    }
    // Only values now in use get evidence; a column filled earlier keeps its own.
    const rfq = await findRfqById(rfqId);
    if (!rfq) return [];
    await saveReadEvidence(
      rfqId,
      null,
      sources.flatMap((source) => {
        const value = headerValue(rfq, source.key);
        const read = textValue(fields[source.key]);
        const inUse = hasOwnColumn(source.key)
          ? value === read.replace("T", " ")
          : Boolean(value);
        return inUse
          ? [{ ...source, value, documentId, documentVersion: document.version }]
          : [];
      }),
    );
    return [];
  } catch (error) {
    console.error("RFQ header extraction failed.", error);
    return ["The RFQ header fields could not be read from this document."];
  }
};

const EXTRACTION_FAILED_MESSAGE =
  "The document could not be read. Try again, or enter the lines by hand.";

/** Lines from a failed run would look complete, so they are removed. */
const failDocument = async (
  rfqId: number,
  documentId: number,
  message: string,
) =>
  withTransaction(async () => {
    await deleteDocumentLineItems(rfqId, documentId);
    await failDocumentExtraction(rfqId, documentId, message);
    await recordAudit({
      actorId: null,
      action: AUDIT_ACTIONS.DOCUMENT_EXTRACTION_FAILED,
      entityType: AUDIT_ENTITIES.DOCUMENT,
      entityId: documentId,
      rfqId,
      data: { message },
    });
  });

/**
 * Reads one document into lines and header fields. Returns false when it
 * failed or was deleted meanwhile; a failed document stays and can be retried.
 */
const readDocument = async (
  rfqId: number,
  documentId: number,
  file: { path: string; originalName: string },
): Promise<boolean> => {
  const usage = emptyTokenUsage();
  try {
    const report = await extractLineItemsFromFile(
      file.path,
      file.originalName,
      (items) => persistExtractedLines(rfqId, documentId, items),
      (percent) => updateDocumentExtractionProgress(rfqId, documentId, percent),
      usage,
      await templateFieldsFor(rfqId),
      rfqId,
    );
    const document = await findRfqDocument(rfqId, documentId);
    if (!document) return false;
    const headerWarnings = await applyHeaderFields(rfqId, document, file);
    await updateDocumentExtractionProgress(
      rfqId,
      documentId,
      100,
      usage,
      file.originalName,
    );
    const lineCount = document.extractedLineCount;
    const { statedLineCount } = report;
    await withTransaction(async () => {
      await saveExtractionReport(rfqId, documentId, {
        expectedLineCount: statedLineCount,
        warnings: [
          ...(lineCount ? [] : ["No line items were found in this document."]),
          ...(statedLineCount !== null && statedLineCount !== lineCount
            ? [
                `The document states ${statedLineCount} line item(s), but ${lineCount} were found.`,
              ]
            : []),
          ...report.warnings,
          ...headerWarnings,
        ],
      });
      await updateDocumentExtractionStatus(
        rfqId,
        documentId,
        DOCUMENT_EXTRACTION_STATUSES.COMPLETED,
      );
      await recordAudit({
        actorId: null,
        action: AUDIT_ACTIONS.DOCUMENT_EXTRACTED,
        entityType: AUDIT_ENTITIES.DOCUMENT,
        entityId: documentId,
        rfqId,
        data: { fileName: document.fileName, lineCount, statedLineCount },
      });
    });
    return true;
  } catch (error) {
    console.error("Line item extraction failed.", error);
    if (usage.inputTokens > 0 || usage.outputTokens > 0) {
      await noteRfqActivity(
        rfqId,
        RFQ_ACTIVITY_TYPES.DOCUMENT_EXTRACTION_FAILED,
        file.originalName,
        null,
        usage,
        { documentId },
      );
    }
    if (await findRfqDocument(rfqId, documentId)) {
      await failDocument(rfqId, documentId, EXTRACTION_FAILED_MESSAGE);
    }
    return false;
  }
};

/** Item numbers, status and clarifications once a document (or group) is done. */
const finishExtraction = async (rfqId: number) => {
  await fillMissingItemNumbers(rfqId, true);
  const rfq = await findRfqById(rfqId);
  if (rfq) await requestMissingFields(rfq);
  await refreshRfqAfterDocuments(rfqId);
};

/** Runs in the background: nobody waits for it, so errors end up in the log. */
const runDocumentExtraction = async (
  rfqId: number,
  documentId: number,
  file: { path: string; originalName: string },
) => {
  try {
    if (await readDocument(rfqId, documentId, file)) {
      await supersedeForDocument(rfqId, documentId);
    }
    await finishExtraction(rfqId);
  } catch (error) {
    console.error(`Finishing document ${documentId} failed.`, error);
  }
};

/**
 * After a restart, rerun extractions that were cut off instead of failing
 * them. Partial lines from the cut-off run are removed first.
 */
export const resumeInterruptedExtractions = async (): Promise<{
  resumed: number;
  failed: number;
}> => {
  if (!env.resumeExtractionsOnStart) {
    return { resumed: 0, failed: await failInterruptedExtractions() };
  }
  const documents = await listInterruptedExtractions();
  let resumed = 0;
  let failed = 0;
  for (const doc of documents) {
    const filePath = path.join(rfqDocumentUploadRoot, doc.storedName);
    const exists = await fs
      .access(filePath)
      .then(() => true)
      .catch(() => false);
    if (!exists) {
      await failDocument(
        doc.rfqId,
        doc.id,
        "The stored file is missing. Upload it again.",
      );
      await refreshRfqAfterDocuments(doc.rfqId);
      failed += 1;
      continue;
    }
    await deleteDocumentLineItems(doc.rfqId, doc.id);
    await resetDocumentForRerun(doc.rfqId, doc.id);
    const file = { path: filePath, originalName: doc.fileName };
    if (doc.groupId) {
      void runGroupDocumentExtraction(doc.rfqId, doc.id, doc.groupId, file);
    } else {
      void runDocumentExtraction(doc.rfqId, doc.id, file);
    }
    resumed += 1;
  }
  return { resumed, failed };
};

/** Saves an uploaded file on the RFQ, ready to be read. */
const saveUploadedDocument = async (
  rfqId: number,
  file: { originalName: string; storedName: string; mimeType: string; path: string },
  user: AuthUser,
  options: { documentType?: string; groupId?: string; groupName?: string } = {},
): Promise<RfqDocument> => {
  const fileHash = await fileSha256(file.path);
  return withTransaction(async () => {
    const document = await insertRfqDocument({
      rfqId,
      fileName: file.originalName,
      storedName: file.storedName,
      mimeType: file.mimeType,
      documentType: documentTypeFromFile(file.originalName, file.mimeType),
      uploadedBy: user.sub,
      isDraft: false,
      extractionStatus: DOCUMENT_EXTRACTION_STATUSES.RUNNING,
      fileHash,
      ...options,
    });
    await auditDocument(document, AUDIT_ACTIONS.DOCUMENT_ADDED, user.sub);
    return {
      ...document,
      duplicateOfDocumentId: await noteRepeatUpload(rfqId, document, user),
    };
  });
};

export const auditDocument = (
  document: RfqDocument,
  action: AuditAction,
  actorId: number | null,
) =>
  recordAudit({
    actorId,
    action,
    entityType: AUDIT_ENTITIES.DOCUMENT,
    entityId: document.id,
    rfqId: document.rfqId,
    data: {
      fileName: document.fileName,
      version: document.version,
      hash: document.fileHash,
    },
  });

/** Starts reading documents already saved as RUNNING; returns at once. */
export const startExtraction = async (
  rfqId: number,
  documents: RfqDocument[],
  actorId: number | null,
) => {
  await updateRfqStatus(rfqId, RFQ_STATUSES.EXTRACTION, actorId);
  await updateRfqProductMatchingStatus(rfqId, PRODUCT_MATCHING_JOB_STATUSES.NONE);
  documents.forEach((document) => {
    const file = {
      path: storedFilePath(document.storedName),
      originalName: document.fileName,
    };
    if (document.groupId) {
      void runGroupDocumentExtraction(rfqId, document.id, document.groupId, file);
    } else {
      void runDocumentExtraction(rfqId, document.id, file);
    }
  });
};

/** Reads a document that failed, or that was kept without being read. */
export const extractRfqDocument = async (
  rfqId: number,
  documentId: number,
  user: AuthUser,
): Promise<RfqDetail> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  if (rfqDocumentsLocked(rfq.status)) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Documents cannot be read after matching has started.",
      { code: "RFQ_DOCUMENTS_LOCKED" },
    );
  }
  const document = await findRfqDocument(rfqId, documentId);
  if (!document) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Document not found.", {
      code: "DOCUMENT_NOT_FOUND",
    });
  }
  if (
    document.extractionStatus !== DOCUMENT_EXTRACTION_STATUSES.FAILED &&
    document.extractionStatus !== DOCUMENT_EXTRACTION_STATUSES.NOT_STARTED
  ) {
    throw AppError(
      HTTP_STATUS.CONFLICT,
      "This document was already read, or is being read now.",
      { code: "DOCUMENT_ALREADY_READ" },
    );
  }
  await ensureRfqTemplate(rfq);
  await withTransaction(async () => {
    await deleteDocumentLineItems(rfqId, documentId);
    await resetDocumentForRerun(rfqId, documentId);
    if (document.groupId) await resetGroupMerge(document.groupId);
    await auditDocument(document, AUDIT_ACTIONS.DOCUMENT_EXTRACTION_STARTED, user.sub);
  });
  await startExtraction(rfqId, [document], user.sub);
  return requireDetail(rfqId);
};

export const addRfqDocument = async (
  rfqId: number,
  file: {
    originalName: string;
    storedName: string;
    mimeType: string;
    path: string;
  },
  user: AuthUser,
) => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  if (!rfq.assignedUserId) {
    await unlinkStoredFile(file.path);
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Assign a user before extracting documents.",
      { code: "RFQ_NOT_ASSIGNED" },
    );
  }
  if (rfqDocumentsLocked(rfq.status)) {
    await unlinkStoredFile(file.path);
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Documents cannot be changed after matching has started.",
      { code: "RFQ_DOCUMENTS_LOCKED" },
    );
  }
  await ensureRfqTemplate(rfq);
  const document = await saveUploadedDocument(rfqId, file, user);
  await startExtraction(rfqId, [document], user.sub);
  return document;
};

/** Same file already on this RFQ: its lines will be superseded after extraction. */
const noteRepeatUpload = async (
  rfqId: number,
  document: RfqDocument,
  user: AuthUser,
): Promise<number | null> => {
  const previous = await findDocumentByHash(
    rfqId,
    document.fileHash,
    document.id,
  );
  if (!previous) return null;
  await noteRfqActivity(
    rfqId,
    RFQ_ACTIVITY_TYPES.DOCUMENT_REUPLOADED,
    document.fileName,
    user.sub,
    null,
    { documentId: document.id, previousDocumentId: previous.id },
  );
  return previous.id;
};

export const addRfqEmailBody = async (
  rfqId: number,
  text: string,
  user: AuthUser,
) => {
  const body = text.trim();
  if (!body) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Paste the email body.", {
      code: "EMAIL_BODY_REQUIRED",
    });
  }
  const rfq = await requireAccessibleRfq(rfqId, user);
  if (rfqDocumentsLocked(rfq.status)) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Documents cannot be changed after matching has started.",
      { code: "RFQ_DOCUMENTS_LOCKED" },
    );
  }
  const existing = await listRfqDocuments(rfqId);
  if (existing.length === 0 && rfq.source === RFQ_SOURCES.MANUAL) {
    await updateRfqSource(rfqId, RFQ_SOURCES.EMAIL);
  }
  const storedName = await storeFile(Buffer.from(body, "utf8"), ".txt");
  await ensureRfqTemplate(rfq);
  const document = await saveUploadedDocument(
    rfqId,
    {
      originalName: EMAIL_BODY_DOCUMENT.fileName,
      storedName,
      mimeType: EMAIL_BODY_DOCUMENT.mimeType,
      path: storedFilePath(storedName),
    },
    user,
    { documentType: EMAIL_BODY_DOCUMENT.documentType },
  );
  await startExtraction(rfqId, [document], user.sub);
  return document;
};

export const EMAIL_BODY_DOCUMENT = {
  fileName: "Email body.txt",
  mimeType: "text/plain",
  documentType: "Email",
} as const;

export const getRfqDocumentFile = async (
  rfqId: number,
  documentId: number,
  user: AuthUser,
) => {
  await requireAccessibleRfq(rfqId, user);
  const document = await findRfqDocument(rfqId, documentId);
  if (!document) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Document not found.", {
      code: "DOCUMENT_NOT_FOUND",
    });
  }
  return document;
};

export const getRawEmailFile = async (
  rfqId: number,
  snapshotId: number,
  user: AuthUser,
) => {
  await requireAccessibleRfq(rfqId, user);
  const storedName = await findRawEmailFile(rfqId, snapshotId);
  if (!storedName) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "The original email was not found.", {
      code: "SOURCE_NOT_FOUND",
    });
  }
  return storedName;
};

type GroupFile = {
  originalName: string;
  storedName: string;
  mimeType: string;
  path: string;
};

/**
 * Check if all documents in a group have completed extraction.
 */
const isGroupExtractionComplete = async (groupId: string): Promise<boolean> => {
  const docs = await listDocumentsByGroup(groupId);
  if (docs.length === 0) return false;
  return docs.every(
    (doc) =>
      doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.COMPLETED ||
      doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.FAILED,
  );
};

/** Description shown for an unpaired line that has no item number. */
const UNPAIRED_PREVIEW_CHARS = 40;

/**
 * Merge line items from all documents in a group into one list.
 * The document with the most lines is the base; lines from the other
 * documents are paired to it by item number, part number, then description,
 * and by position only when the counts match. Unpaired lines are kept.
 * Returns the document the merged lines now belong to.
 */
const mergeGroupDocuments = async (
  rfqId: number,
  groupId: string,
): Promise<number | null> => {
  if (!(await claimGroupMerge(groupId))) return null;
  const docs = await listDocumentsByGroup(groupId);
  const successDocs = docs.filter(
    (doc) => doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.COMPLETED,
  );
  if (successDocs.length === 0) return null;
  if (successDocs.length === 1) return successDocs[0]?.id ?? null;

  const allItems = await listLineItems(rfqId);
  const itemsByDoc = successDocs.map((doc) => ({
    doc,
    items: allItems.filter((item) => item.sourceDocumentId === doc.id),
  }));
  const base = itemsByDoc.reduce((best, entry) =>
    entry.items.length > best.items.length ? entry : best,
  );

  // Base lines are updated in place, so what users reviewed on them is kept.
  const merged: RfqLineItem[] = [...base.items];
  const unpaired: string[] = [];
  for (const entry of itemsByDoc) {
    if (entry === base) continue;
    const pairs = pairLines(entry.items, merged, {
      positionFallback: entry.items.length === base.items.length,
    });
    const paired = new Set(pairs.map((pair) => pair.newIndex));
    for (const pair of pairs) {
      const item = entry.items[pair.newIndex];
      const target = merged[pair.oldIndex];
      if (!item || !target) continue;
      // Base document values win for item number, quantity and maker.
      const updated = await updateLineItemRow(
        rfqId,
        target.id,
        keepReviewedValues(
          target,
          mergeLineItemFields(item, target),
          await listFieldEvidence(rfqId, [target.id]),
        ),
      );
      if (!updated) continue;
      merged[pair.oldIndex] = updated;
      await recordMergedLine(updated, item.id);
      await deleteLineItemRow(rfqId, item.id);
    }
    for (const [index, item] of entry.items.entries()) {
      if (paired.has(index)) continue;
      await setLineItemDocument(item.id, base.doc.id);
      merged.push({ ...item, sourceDocumentId: base.doc.id });
      unpaired.push(
        `${entry.doc.fileName}: ${item.customerItemNumber || item.description.slice(0, UNPAIRED_PREVIEW_CHARS)}`,
      );
    }
  }
  if (unpaired.length) {
    await noteRfqActivity(
      rfqId,
      RFQ_ACTIVITY_TYPES.GROUP_MERGE_UNPAIRED,
      String(unpaired.length),
      null,
      null,
      { groupId, lines: unpaired },
    );
  }
  return base.doc.id;
};

/** Merge a finished group exactly once, then supersede older uploads. */
const finishGroupIfComplete = async (rfqId: number, groupId: string) => {
  if (!(await isGroupExtractionComplete(groupId))) return;
  const baseDocId = await withTransaction(() =>
    mergeGroupDocuments(rfqId, groupId),
  );
  if (baseDocId) await supersedeForDocument(rfqId, baseDocId);
  await finishExtraction(rfqId);
};

/**
 * Run document extraction for a group document.
 * After completion, checks if all group docs are done and merges if so.
 */
const runGroupDocumentExtraction = async (
  rfqId: number,
  documentId: number,
  groupId: string,
  file: { path: string; originalName: string },
) => {
  try {
    await readDocument(rfqId, documentId, file);
    // A failed document counts as done: the group is merged without it.
    await finishGroupIfComplete(rfqId, groupId);
    await refreshRfqAfterDocuments(rfqId);
  } catch (error) {
    console.error(`Finishing group document ${documentId} failed.`, error);
  }
};

/**
 * Upload multiple documents as a group.
 * Line items are merged by item number / part number / description
 * after all extractions complete.
 */
export const addRfqDocumentGroup = async (
  rfqId: number,
  files: GroupFile[],
  user: AuthUser,
): Promise<RfqDocument[]> => {
  if (files.length < 2) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "A document group requires at least 2 files.",
      { code: "GROUP_TOO_SMALL" },
    );
  }

  const rfq = await requireAccessibleRfq(rfqId, user);
  if (!rfq.assignedUserId) {
    for (const file of files) {
      await unlinkStoredFile(file.path);
    }
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Assign a user before uploading documents.",
      { code: "RFQ_NOT_ASSIGNED" },
    );
  }
  if (rfqDocumentsLocked(rfq.status)) {
    for (const file of files) {
      await unlinkStoredFile(file.path);
    }
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Documents cannot be changed after matching has started.",
      { code: "RFQ_DOCUMENTS_LOCKED" },
    );
  }

  await ensureRfqTemplate(rfq);
  const groupId = randomUUID();
  const groupName = `Group (${files.length} files)`;
  const documents: RfqDocument[] = [];

  // Insert all documents with same groupId
  for (const file of files) {
    documents.push(
      await saveUploadedDocument(rfqId, file, user, { groupId, groupName }),
    );
  }

  await startExtraction(rfqId, documents, user.sub);
  return documents;
};

/**
 * Remove all documents in a group.
 */
export const removeRfqDocumentGroup = async (
  rfqId: number,
  groupId: string,
  user: AuthUser,
): Promise<{ deletedDocCount: number; deletedLineCount: number }> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  if (rfqDocumentsLocked(rfq.status)) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Documents cannot be changed after matching has started.",
      { code: "RFQ_DOCUMENTS_LOCKED" },
    );
  }

  const docs = await listDocumentsByGroup(groupId);
  if (docs.length === 0 || docs[0]?.rfqId !== rfqId) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Document group not found.", {
      code: "GROUP_NOT_FOUND",
    });
  }

  // Delete stored files
  for (const doc of docs) {
    const filePath = path.join(rfqDocumentUploadRoot, doc.storedName);
    await unlinkStoredFile(filePath);
  }

  const result = await withTransaction(async () => {
    for (const doc of docs) {
      await auditDocument(doc, AUDIT_ACTIONS.DOCUMENT_DELETED, user.sub);
    }
    return deleteDocumentGroup(rfqId, groupId);
  });
  await refreshRfqAfterDocuments(rfqId);
  return result;
};

/** Rerun extraction for every document, e.g. after a template change. */
const reextractDocuments = async (rfqId: number, documents: RfqDocument[]) => {
  const groups = new Set<string>();
  const runs: (() => void)[] = [];
  for (const doc of documents) {
    const filePath = path.join(rfqDocumentUploadRoot, doc.storedName);
    const exists = await fs
      .access(filePath)
      .then(() => true)
      .catch(() => false);
    if (!exists) {
      console.error(`Re-extract skipped: file missing for document ${doc.id}.`);
      continue;
    }
    await deleteDocumentLineItems(rfqId, doc.id);
    await resetDocumentForRerun(rfqId, doc.id);
    const file = { path: filePath, originalName: doc.fileName };
    const groupId = doc.groupId;
    if (groupId) {
      if (!groups.has(groupId)) {
        groups.add(groupId);
        await resetGroupMerge(groupId);
      }
      runs.push(() => void runGroupDocumentExtraction(rfqId, doc.id, groupId, file));
    } else {
      runs.push(() => void runDocumentExtraction(rfqId, doc.id, file));
    }
  }
  if (!runs.length) return;
  await updateRfqStatus(rfqId, RFQ_STATUSES.EXTRACTION);
  await updateRfqProductMatchingStatus(rfqId, PRODUCT_MATCHING_JOB_STATUSES.NONE);
  runs.forEach((run) => run());
};

/**
 * Choose the RFQ's template. Lines already extracted with another template
 * are only replaced when the caller confirms with reextract: true.
 */
export const chooseRfqTemplate = async (
  rfqId: number,
  input: { templateId: number; reextract: boolean },
  user: AuthUser,
): Promise<RfqDetail> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  if (rfqDocumentsLocked(rfq.status)) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "The template cannot be changed after matching has started.",
      { code: "RFQ_DOCUMENTS_LOCKED" },
    );
  }
  const template = await requireActiveTemplate(input.templateId);
  const documents = (await listRfqDocuments(rfqId)).filter(
    (doc) =>
      !doc.isDraft &&
      doc.extractionStatus !== DOCUMENT_EXTRACTION_STATUSES.NOT_STARTED,
  );
  if (
    documents.some(
      (doc) =>
        doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.RUNNING ||
        doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.PENDING,
    )
  ) {
    throw AppError(
      HTTP_STATUS.CONFLICT,
      "Wait for extraction to finish before changing the template.",
      { code: "EXTRACTION_RUNNING" },
    );
  }
  const extracted = documents.some((doc) => doc.extractedLineCount > 0);
  if (extracted && !input.reextract) {
    throw AppError(
      HTTP_STATUS.CONFLICT,
      "Lines were already extracted with the current template. Re-extract to use the new one.",
      {
        code: "TEMPLATE_CHANGE_NEEDS_REEXTRACT",
        details: { documentCount: documents.length },
      },
    );
  }
  await withTransaction(async () => {
    await setRfqTemplateRow(rfqId, template.id, template.fields);
    await audit(rfqId, AUDIT_ACTIONS.RFQ_TEMPLATE_CHANGED, user.sub, {
      templateId: template.id,
      templateName: template.name,
      reextract: extracted && input.reextract,
    });
  });
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "template_selected",
      data: {
        templateId: template.id,
        templateName: template.name,
        reextract: extracted && input.reextract,
      },
      createdBy: user.sub,
    });
  } catch {
    // non-fatal
  }
  if (extracted && input.reextract) {
    await reextractDocuments(rfqId, documents);
  }
  return requireDetail(rfqId);
};

export const startRfqProductMatching = async (
  rfqId: number,
  user: AuthUser,
): Promise<RfqDetail> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  if (
    rfq.status === RFQ_STATUSES.SUPPLIER_IDENTIFICATION &&
    rfq.productMatchingStatus === PRODUCT_MATCHING_JOB_STATUSES.COMPLETED
  ) {
    await matchRfqLineSuppliers(
      await listActiveLineItems(rfqId),
      rfq.templateFields,
    );
    await refreshAfterChange(rfqId, user.sub);
    return requireDetail(rfqId);
  }
  if (rfq.status !== RFQ_STATUSES.REVIEW) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Matching can start only after extraction is reviewed.",
      { code: "RFQ_NOT_IN_REVIEW" },
    );
  }
  if (rfq.productMatchingStatus === PRODUCT_MATCHING_JOB_STATUSES.RUNNING) {
    return requireDetail(rfqId);
  }
  if (!rfq.assignedUserId) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Assign a user before starting matching.",
      { code: "RFQ_NOT_ASSIGNED" },
    );
  }
  const splitItems = await withTransaction(async () => {
    const items = await listActiveLineItems(rfqId);
    if (!items.length) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        "Add or activate line items before starting matching.",
        { code: "LINE_ITEMS_REQUIRED" },
      );
    }
    const blocked = linesNotReady(
      items,
      await fieldsForRfq(rfq),
      await listFieldEvidence(rfqId),
    );
    const incomplete = blocked.filter((line) => line.missing.length);
    if (incomplete.length) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        `${incomplete.length} line item(s) are missing required fields.`,
        { code: "REQUIRED_FIELDS_MISSING", details: { lines: incomplete } },
      );
    }
    if (blocked.length) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        `${blocked.length} line item(s) have mandatory fields that nobody has verified. Check them on the Spec review tab.`,
        { code: "REQUIRED_FIELDS_UNVERIFIED", details: { lines: blocked } },
      );
    }
    items.forEach((line) => assertUsableQuantity(line.quantity));
    const split = await splitMultiMakerLines(rfqId);
    await updateRfqStatus(
      rfqId,
      RFQ_STATUSES.SUPPLIER_IDENTIFICATION,
      user.sub,
    );
    await updateRfqProductMatchingStatus(
      rfqId,
      PRODUCT_MATCHING_JOB_STATUSES.RUNNING,
    );
    await audit(rfqId, AUDIT_ACTIONS.RFQ_SOURCING_STARTED, user.sub, {
      lineCount: items.length,
    });
    return split;
  });
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "product_matching_started",
      data: {},
      createdBy: user.sub,
    });
  } catch {
    // ignore
  }
  void matchRfqLineProducts(splitItems, matchContextFor(rfq))
    .then(async () => {
      const latest = await listActiveLineItems(rfqId);
      await matchRfqLineSuppliers(latest, rfq.templateFields);
      await refreshAfterChange(rfqId, null);
      await updateRfqProductMatchingStatus(
        rfqId,
        PRODUCT_MATCHING_JOB_STATUSES.COMPLETED,
      );
      try {
        await insertRfqActivity({
          rfqId,
          eventType: "product_matching_completed",
          data: {},
          createdBy: user.sub,
        });
      } catch {
        // ignore
      }
    })
    .catch(async (error) => {
      console.error("Product matching failed.", error);
      await updateRfqStatus(rfqId, RFQ_STATUSES.REVIEW);
      await updateRfqProductMatchingStatus(
        rfqId,
        PRODUCT_MATCHING_JOB_STATUSES.NONE,
      );
    });
  return requireDetail(rfqId);
};

export const confirmRfqLineProductMatch = async (
  rfqId: number,
  lineItemId: number,
  optionIndex: number,
  user: AuthUser,
): Promise<RfqLineItem> => {
  const item = await requireLineOnRfq(rfqId, lineItemId, user);
  const target = item.productMatches.find(
    (match) => match.optionIndex === optionIndex && match.productId,
  );
  if (!target) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "No catalog product to confirm.", {
      code: "PRODUCT_MATCH_MISSING",
    });
  }
  const productMatches = await confirmLineProductMatch(item, optionIndex);
  const confirmed = productMatches.find(
    (match) => match.optionIndex === optionIndex,
  );
  const current = await requireRfq(rfqId);
  if (confirmed) {
    await rememberConfirmedMatch(item, confirmed, matchContextFor(current));
  }
  const updated = { ...item, productMatches };
  await matchLineSuppliers(updated, current.templateFields);
  await auditLine(item, AUDIT_ACTIONS.PRODUCT_MATCH_CONFIRMED, user, {
    productId: target.productId,
  });
  await refreshAfterChange(rfqId, user.sub);
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "product_match_confirmed",
      data: { lineItemId, optionIndex, productId: target?.productId ?? null },
      createdBy: user.sub,
    });
  } catch {
    // ignore
  }
  return (
    (await listLineItems(rfqId)).find((row) => row.id === lineItemId) ?? updated
  );
};

const requireLineOnRfq = async (
  rfqId: number,
  lineItemId: number,
  user: AuthUser,
): Promise<RfqLineItem> => {
  assertInSourcing(await requireAccessibleRfq(rfqId, user));
  const items = await listLineItems(rfqId);
  const item = items.find((row) => row.id === lineItemId);
  if (!item) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Line item not found.", {
      code: "LINE_ITEM_NOT_FOUND",
    });
  }
  assertLineActive(item);
  return item;
};

const assertLineActive = (item: RfqLineItem) => {
  if (item.isActive) return;
  throw AppError(
    HTTP_STATUS.BAD_REQUEST,
    "This line item is inactive. Activate it first.",
    { code: "LINE_ITEM_INACTIVE" },
  );
};

/**
 * Sets one supplier ticked or unticked on many lines in one go, then
 * rebuilds the draft packs once. Explicit (not a toggle), so repeating the
 * same request is harmless.
 */
export const setRfqSupplierSelection = async (
  rfqId: number,
  input: { supplierId: number; lineItemIds: number[]; selected: boolean },
  user: AuthUser,
): Promise<RfqDetail> => {
  assertInSourcing(await requireAccessibleRfq(rfqId, user));
  const wanted = new Set(input.lineItemIds);
  const lines = (await listLineItems(rfqId)).filter((item) => wanted.has(item.id));
  if (lines.length !== wanted.size) {
    throw AppError(
      HTTP_STATUS.NOT_FOUND,
      "Some line items were not found on this RFQ.",
      { code: "LINE_ITEM_NOT_FOUND" },
    );
  }
  lines.forEach(assertLineActive);
  const status = input.selected
    ? SUPPLIER_MATCH_STATUSES.SELECTED
    : SUPPLIER_MATCH_STATUSES.UNSELECTED;
  const facts = await loadSourcingFacts(rfqId);
  const changing = lines.filter((line) => {
    const match = (line.supplierMatches ?? []).find(
      (entry) => entry.supplierId === input.supplierId,
    );
    return match && match.matchStatus !== status;
  });
  if (input.selected) {
    changing.forEach((line) => assertNotBarred(facts, line.id, input.supplierId));
  }
  if (changing.length) {
    await withTransaction(async () => {
      for (const line of changing) {
        await setSupplierMatchStatus(line.id, input.supplierId, status);
      }
      await auditSupplierChoice(rfqId, user, {
        supplierId: input.supplierId,
        lineItemIds: changing.map((line) => line.id),
        selected: input.selected,
      });
      await refreshAfterChange(rfqId, user.sub);
    });
    try {
      await insertRfqActivity({
        rfqId,
        eventType: "supplier_selection_changed",
        data: {
          supplierId: input.supplierId,
          selected: input.selected,
          lineItemIds: lines.map((line) => line.id),
        },
        createdBy: user.sub,
      });
    } catch {
      // ignore
    }
  }
  return requireDetail(rfqId);
};


export const confirmRfqLineSupplierMatch = async (
  rfqId: number,
  lineItemId: number,
  supplierId: number,
  user: AuthUser,
): Promise<RfqLineItem> => {
  const item = await requireLineOnRfq(rfqId, lineItemId, user);
  const wasSelected = (item.supplierMatches ?? []).some(
    (match) =>
      match.supplierId === supplierId &&
      match.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED,
  );
  if (!wasSelected) {
    assertNotBarred(await loadSourcingFacts(rfqId), lineItemId, supplierId);
  }
  await withTransaction(async () => {
    await selectLineSupplier(item, supplierId);
    await auditSupplierChoice(rfqId, user, {
      supplierId,
      lineItemIds: [lineItemId],
      selected: !wasSelected,
    });
    await refreshAfterChange(rfqId, user.sub);
  });
  const latest = await listActiveLineItems(rfqId);
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "supplier_match_selected",
      data: { lineItemId, supplierId },
      createdBy: user.sub,
    });
  } catch {
    // ignore
  }
  return latest.find((row) => row.id === lineItemId) ?? item;
};

/** A blocked supplier is listed on the line but not ticked. */
const addSupplierToLine = async (
  item: RfqLineItem,
  supplierId: number,
  user: AuthUser,
) => {
  await withTransaction(async () => {
    await addManualLineSupplier(item, supplierId);
    await auditSupplierChoice(item.rfqId, user, {
      supplierId,
      lineItemIds: [item.id],
      added: true,
    });
    await refreshAfterChange(item.rfqId, user.sub);
  });
  return listActiveLineItems(item.rfqId);
};

export const addRfqLineSupplierMatch = async (
  rfqId: number,
  lineItemId: number,
  supplierId: number,
  user: AuthUser,
): Promise<RfqLineItem> => {
  const item = await requireLineOnRfq(rfqId, lineItemId, user);
  const latest = await addSupplierToLine(item, supplierId, user);
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "supplier_match_added",
      data: { lineItemId, supplierId },
      createdBy: user.sub,
    });
  } catch {
    // ignore
  }
  return latest.find((row) => row.id === lineItemId) ?? item;
};

/**
 * Creates a supplier from the RFQ's Suppliers tab: it is always active, is
 * added as a supplier of the line's catalogue product (when matched), and is
 * ticked on the line so it gets the item in its enquiry.
 */
export const createRfqLineSupplier = async (
  rfqId: number,
  lineItemId: number,
  input: SupplierInput,
  user: AuthUser,
): Promise<{ supplier: Supplier; lineItem: RfqLineItem }> => {
  const item = await requireLineOnRfq(rfqId, lineItemId, user);
  // Buyers may add a supplier here; approving it is done in Masters.
  const supplier = await createSupplier(
    {
      ...input,
      status: MASTER_STATUSES.ACTIVE,
      approvalStatus: SUPPLIER_APPROVAL_STATUSES.PROVISIONAL,
    },
    user.sub,
  );
  // Only a confirmed product, or the only one found; never a guess among several.
  const catalogMatches = (item.productMatches ?? []).filter(
    (match) => match.productId,
  );
  const product =
    catalogMatches.find(
      (match) => match.matchStatus === PRODUCT_MATCH_STATUSES.CONFIRMED,
    ) ?? (catalogMatches.length === 1 ? catalogMatches[0] : undefined);
  if (product?.productId) {
    await linkProductSupplier(product.productId, supplier.id);
  }
  const latest = await addSupplierToLine(item, supplier.id, user);
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "supplier_created_for_line",
      data: {
        lineItemId,
        supplierId: supplier.id,
        productId: product?.productId ?? null,
      },
      createdBy: user.sub,
    });
  } catch {
    // ignore
  }
  return {
    supplier,
    lineItem: latest.find((row) => row.id === lineItemId) ?? item,
  };
};

/** Runs one step of the approval and enquiry flow; all of them answer with the new state. */
const sourcingStep =
  <Input>(step: (rfqId: number, input: Input, user: AuthUser) => Promise<unknown>) =>
  async (rfqId: number, input: Input, user: AuthUser): Promise<SourcingView> => {
    await requireAccessibleRfq(rfqId, user);
    await step(rfqId, input, user);
    return buildSourcingView(rfqId);
  };

export const getSourcing = sourcingStep<void>(async () => undefined);

export const checkSourcing = sourcingStep<void>(async (rfqId, _input, user) => {
  assertInSourcing(await requireRfq(rfqId));
  await refreshAfterChange(rfqId, user.sub);
});

export const submitRfqShortlist = sourcingStep<void>((rfqId, _input, user) =>
  submitShortlist(rfqId, user),
);

export const askSupplierException = sourcingStep<{
  lineItemId: number;
  supplierId: number;
  reason: string;
}>(requestSupplierException);

export const askFieldException = async (
  rfqId: number,
  input: { lineItemId: number; key: string; reason: string },
  user: AuthUser,
): Promise<SpecReview> => {
  await requestFieldException(await requireAccessibleRfq(rfqId, user), input, user);
  return getSpecReview(rfqId, user);
};

export const createRfqSupplierEnquiries = async (
  rfqId: number,
  user: AuthUser,
): Promise<RfqDetail> => {
  await requireAccessibleRfq(rfqId, user);
  await prepareEnquiries(rfqId, user);
  return requireDetail(rfqId);
};

export const setRfqEnquiryTerms = sourcingStep<{
  enquiryIds: number[];
  deadline: string | null;
  terms: EnquiryTerms;
}>(editEnquiryTerms);

export const submitRfqEnquiries = sourcingStep<number[]>(submitEnquiries);

/** What each enquiry sends: the stored version, exactly as it is approved. */
export const previewRfqSupplierEnquiries = async (rfqId: number, user: AuthUser) => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  const [versions, enquiries] = await Promise.all([
    listEnquiryVersions(rfqId),
    listEnquiriesForRfq(rfqId),
  ]);
  return versions.flatMap((version) => {
    const enquiry = enquiries.find((row) => row.id === version.enquiryId);
    if (!enquiry) return [];
    return [
      {
        enquiryId: enquiry.id,
        versionId: version.id,
        version: version.version,
        versionStatus: version.status,
        supplierId: enquiry.supplierId,
        supplierName: enquiry.supplierName,
        toEmail: version.toEmail,
        subject: enquiryEmail(rfq.internalId, enquiry.supplierName, version).subject,
        deadline: version.deadline,
        terms: version.terms,
        status: enquiry.status,
        ...version.content,
      },
    ];
  });
};

/** Queues approved enquiries; the outbox worker sends them. */
export const sendRfqSupplierEnquiries = async (
  rfqId: number,
  user: AuthUser,
  enquiryIds: number[],
): Promise<RfqDetail> => {
  await requireAccessibleRfq(rfqId, user);
  await accessTokenForUser(user.sub);
  await queueEnquiries(rfqId, enquiryIds, user);
  wakeOutbox();
  return requireDetail(rfqId);
};

export const removeRfqDocument = async (
  rfqId: number,
  documentId: number,
  user: AuthUser,
) => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  if (rfqDocumentsLocked(rfq.status)) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Documents cannot be changed after matching has started.",
      { code: "RFQ_DOCUMENTS_LOCKED" },
    );
  }
  const removed = await withTransaction(async () => {
    const deleted = await deleteRfqDocumentRow(rfqId, documentId);
    if (deleted) {
      await auditDocument(
        deleted.document,
        AUDIT_ACTIONS.DOCUMENT_DELETED,
        user.sub,
      );
    }
    return deleted;
  });
  if (!removed) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Document not found.", {
      code: "DOCUMENT_NOT_FOUND",
    });
  }
  await refreshRfqAfterDocuments(rfqId);
  return removed;
};

export const getSpecReview = async (
  rfqId: number,
  user: AuthUser,
): Promise<SpecReview> => buildSpecReview(await requireAccessibleRfq(rfqId, user));

export const verifyRfqFields = async (
  rfqId: number,
  items: (FieldRef & { value: string })[],
  user: AuthUser,
): Promise<SpecReview> => {
  await verifyFields(await requireAccessibleRfq(rfqId, user), items, user);
  return getSpecReview(rfqId, user);
};

export const correctRfqField = async (
  rfqId: number,
  input: FieldRef & { value?: unknown },
  user: AuthUser,
): Promise<SpecReview> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  await saveRfqOrThrowUnique(() =>
    correctField(
      rfq,
      { lineItemId: input.lineItemId, key: input.key },
      input.value,
      user,
    ),
  );
  return getSpecReview(rfqId, user);
};

export const requestRfqClarification = async (
  rfqId: number,
  input: FieldRef & { note: string },
  user: AuthUser,
): Promise<SpecReview> => {
  await requestClarification(
    await requireAccessibleRfq(rfqId, user),
    { lineItemId: input.lineItemId, key: input.key },
    input.note,
    user,
  );
  return getSpecReview(rfqId, user);
};
