import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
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
import { emptyTokenUsage } from "./extractionTokens.js";
import { env } from "../../config/env.js";
import { findUserById } from "../../db/auth/authDb.js";
import type { AuthUser } from "../../types/auth.js";
import type {
  EmailRfqInput,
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
import { setSupplierMatchStatus } from "../../db/rfq/supplierMatchDb.js";
import { pairLines } from "./linePairing.js";
import { cleanExtraFields } from "../templates/extraFieldValues.js";
import { extractRfqHeaderFields } from "./headerExtraction.js";
import { enquiryContentsForRfq } from "../mail/enquiryMailService.js";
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
  buildVendorEnquiries,
  matchLineSuppliers,
  matchRfqLineSuppliers,
  refreshVendorEnquiryPacks,
  selectLineSupplier,
  sendVendorEnquiries,
} from "./supplierMatchService.js";
import { createSupplier } from "../suppliers/supplierService.js";
import { linkProductSupplier } from "../../db/products/productDb.js";
import {
  MASTER_STATUSES,
  type Supplier,
  type SupplierInput,
} from "../../types/masters.js";
import { PG_ERROR_CODES } from "../../db/_shared/index.js";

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

const requireAccessibleRfq = async (rfqId: number, user: AuthUser) => {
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
  const fields = await fieldsForRfq(detail);
  return {
    ...detail,
    lineItems: detail.lineItems.map((line) => ({
      ...line,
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
const ensureRfqTemplate = async (rfq: Rfq) => {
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
  const matched = await listActiveLineItems(rfqId);
  const enquiries = await refreshVendorEnquiryPacks(matched, rfqId);
  if (enquiries.some((enquiry) => enquiry.status === ENQUIRY_STATUSES.DRAFT)) {
    await updateRfqStatus(rfqId, RFQ_STATUSES.SUPPLIER_ENQUIRY);
  }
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
    return await run();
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
    await fillMissingRfqNumbers(existing.id, customerRfqNumber, docNumber);
  } catch (error) {
    if (!uniqueNumberConflict(error)) throw error;
  }
  return requireDetail(existing.id);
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
    const rfq = await insertRfq(input, user.sub);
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
    const rfq = await insertEmailRfq(input);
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

const assertRfqOpen = (rfq: Rfq) => {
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

export const updateRfqForm = async (
  rfqId: number,
  input: RfqHeaderInput,
  user: AuthUser,
): Promise<RfqDetail> => {
  assertRfqOpen(await requireAccessibleRfq(rfqId, user));
  if (!input.buyerEmail.trim()) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Buyer email is required.", {
      code: "BUYER_EMAIL_REQUIRED",
    });
  }
  const updated = await saveRfqOrThrowUnique(() =>
    updateRfqHeader(rfqId, input),
  );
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
  await updateRfqStatus(rfqId, status);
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
    await updateLineItemRow(rfqId, item.id, {
      ...toLineItemInput(item),
      customerItemNumber: next,
    });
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
  const created = await insertLineItem(rfqId, await withItemNumber(rfqId, cleaned));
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
  const cleaned = await withCleanExtraFields(rfq, input);
  const updated = await updateLineItemRow(
    rfqId,
    lineItemId,
    await withItemNumber(rfqId, cleaned, lineItemId),
  );
  if (!updated) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Line item not found.", {
      code: "LINE_ITEM_NOT_FOUND",
    });
  }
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
  await requireAccessibleRfq(rfqId, user);
  const deleted = await deleteLineItemRow(rfqId, lineItemId);
  if (!deleted) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Line item not found.", {
      code: "LINE_ITEM_NOT_FOUND",
    });
  }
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
  const inSupplierStage =
    rfq.status === RFQ_STATUSES.SUPPLIER_IDENTIFICATION ||
    rfq.status === RFQ_STATUSES.SUPPLIER_ENQUIRY;
  if (rfqDocumentsLocked(rfq.status) && !inSupplierStage) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Line items cannot be switched after enquiries are sent.",
      { code: "RFQ_LINE_ITEMS_LOCKED" },
    );
  }
  const detail = await requireDetail(rfqId);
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
  const alreadySent = detail.enquiries.some(
    (enquiry) =>
      enquiry.status === ENQUIRY_STATUSES.SENT &&
      enquiry.items.some((item) => optionIds.has(item.lineItemId)),
  );
  if (alreadySent) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "This line was already sent to a supplier.",
      { code: "LINE_ITEM_ALREADY_SENT" },
    );
  }

  const reason = (input.reason ?? "").trim().toUpperCase();
  const inactiveReason = input.isActive
    ? ""
    : USER_INACTIVE_REASONS.find((value) => value === reason) ??
      LINE_ITEM_INACTIVE_REASONS.MANUAL;
  const changed = await setLineItemActive(
    rfqId,
    lineItemId,
    input.isActive,
    inactiveReason,
    user.sub,
  );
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
    inSupplierStage &&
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
    await refreshEnquiriesAfterSupplierChange(rfqId);
  }
  return requireDetail(rfqId);
};

export const removeRfq = async (rfqId: number): Promise<void> => {
  await requireRfq(rfqId);
  const documents = await listRfqDocuments(rfqId);
  const deleted = await deleteRfqRow(rfqId);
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

const persistExtractedLines = async (
  rfqId: number,
  documentId: number,
  items: RfqLineItemInput[],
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
    if (!(await findRfqDocument(rfqId, documentId))) return;
    const found = item.customerItemNumber.trim()
      ? byKey.get(lineItemMatchKey(item))
      : byRow.get(rowMatchKey(item));
    if (found) {
      const merged = mergeLineItemFields(found, item);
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
      if (updated) remember(updated);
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
  }
};

const unlinkStoredFile = async (filePath: string) => {
  try {
    await fs.unlink(filePath);
  } catch {
    // File may already be gone.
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

const fileSha256 = async (filePath: string) => {
  try {
    return createHash("sha256")
      .update(await fs.readFile(filePath))
      .digest("hex");
  } catch {
    return "";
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
 * empty header boxes. Never fails the document: errors are only logged.
 */
const applyHeaderFields = async (
  rfqId: number,
  documentId: number,
  file: { path: string; originalName: string },
) => {
  try {
    const { fields, usage } = await extractRfqHeaderFields(
      file.path,
      file.originalName,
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
    if (!Object.keys(fields).length) return;
    await mergeRfqHeaderFields(rfqId, fields);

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
        await fillEmptyRfqColumn(rfqId, column, value);
      } catch (error) {
        // An RFQ number already used by another RFQ stays only in header_fields.
        console.warn(`Header fill skipped for ${column}.`, (error as Error).message);
      }
    }
  } catch (error) {
    console.error("RFQ header extraction failed.", error);
  }
};

const discardFailedDocument = async (
  rfqId: number,
  documentId: number,
  filePath: string,
) => {
  await deleteRfqDocumentRow(rfqId, documentId);
  await unlinkStoredFile(filePath);
};

const runDocumentExtraction = async (
  rfqId: number,
  documentId: number,
  file: { path: string; originalName: string },
) => {
  const usage = emptyTokenUsage();
  try {
    await extractLineItemsFromFile(
      file.path,
      file.originalName,
      (items) => persistExtractedLines(rfqId, documentId, items),
      (percent) => updateDocumentExtractionProgress(rfqId, documentId, percent),
      usage,
      await templateFieldsFor(rfqId),
    );
    if (!(await findRfqDocument(rfqId, documentId))) return;
    await updateDocumentExtractionProgress(
      rfqId,
      documentId,
      100,
      usage,
      file.originalName,
    );
    await fillMissingItemNumbers(rfqId, true);
    await updateDocumentExtractionStatus(
      rfqId,
      documentId,
      DOCUMENT_EXTRACTION_STATUSES.COMPLETED,
    );
    await supersedeForDocument(rfqId, documentId);
    await applyHeaderFields(rfqId, documentId, file);
    await refreshRfqAfterDocuments(rfqId);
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
    await discardFailedDocument(rfqId, documentId, file.path);
    await refreshRfqAfterDocuments(rfqId);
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
      await discardFailedDocument(doc.rfqId, doc.id, filePath);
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
  const document = await insertRfqDocument({
    rfqId,
    fileName: file.originalName,
    storedName: file.storedName,
    mimeType: file.mimeType,
    documentType: documentTypeFromFile(file.originalName, file.mimeType),
    uploadedBy: user.sub,
    isDraft: false,
    extractionStatus: DOCUMENT_EXTRACTION_STATUSES.RUNNING,
    fileHash: await fileSha256(file.path),
  });
  const duplicateOf = await noteRepeatUpload(rfqId, document, user);
  await updateRfqStatus(rfqId, RFQ_STATUSES.EXTRACTION);
  await updateRfqProductMatchingStatus(
    rfqId,
    PRODUCT_MATCHING_JOB_STATUSES.NONE,
  );
  void runDocumentExtraction(rfqId, document.id, {
    path: file.path,
    originalName: file.originalName,
  });
  return { ...document, duplicateOfDocumentId: duplicateOf };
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
  await fs.mkdir(rfqDocumentUploadRoot, { recursive: true });
  const storedName = `${Date.now()}-${Math.round(Math.random() * 1e9)}.txt`;
  const filePath = path.join(rfqDocumentUploadRoot, storedName);
  await fs.writeFile(filePath, body, "utf8");
  await ensureRfqTemplate(rfq);
  const document = await insertRfqDocument({
    rfqId,
    fileName: "Email body.txt",
    storedName,
    mimeType: "text/plain",
    documentType: "Email",
    uploadedBy: user.sub,
    isDraft: false,
    extractionStatus: DOCUMENT_EXTRACTION_STATUSES.RUNNING,
    fileHash: await fileSha256(filePath),
  });
  const duplicateOf = await noteRepeatUpload(rfqId, document, user);
  await updateRfqStatus(rfqId, RFQ_STATUSES.EXTRACTION);
  await updateRfqProductMatchingStatus(
    rfqId,
    PRODUCT_MATCHING_JOB_STATUSES.NONE,
  );
  void runDocumentExtraction(rfqId, document.id, {
    path: filePath,
    originalName: "Email body.txt",
  });
  return { ...document, duplicateOfDocumentId: duplicateOf };
};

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
  const docs = await listDocumentsByGroup(groupId);
  const successDocs = docs.filter(
    (doc) => doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.COMPLETED,
  );
  if (successDocs.length === 0) return null;
  if (successDocs.length === 1) return successDocs[0]?.id ?? null;

  const allItems = await listLineItems(rfqId);
  const itemsByDoc = successDocs.map((doc) => ({
    doc,
    items: allItems
      .filter((item) => item.sourceDocumentId === doc.id)
      .map(toLineItemInput),
  }));
  const base = itemsByDoc.reduce((best, entry) =>
    entry.items.length > best.items.length ? entry : best,
  );

  const merged: RfqLineItemInput[] = [...base.items];
  const unpaired: string[] = [];
  for (const entry of itemsByDoc) {
    if (entry === base) continue;
    const pairs = pairLines(entry.items, merged, {
      positionFallback: entry.items.length === base.items.length,
    });
    const paired = new Set(pairs.map((pair) => pair.newIndex));
    pairs.forEach((pair) => {
      const item = entry.items[pair.newIndex];
      const target = merged[pair.oldIndex];
      // Base document values win for item number, quantity and maker.
      if (item && target) merged[pair.oldIndex] = mergeLineItemFields(item, target);
    });
    entry.items.forEach((item, index) => {
      if (paired.has(index)) return;
      merged.push(item);
      unpaired.push(
        `${entry.doc.fileName}: ${item.customerItemNumber || item.description.slice(0, UNPAIRED_PREVIEW_CHARS)}`,
      );
    });
  }

  for (const [index, item] of merged.entries()) {
    const numbered = item.customerItemNumber.trim()
      ? item
      : { ...item, customerItemNumber: String(index + 1) };
    await insertLineItem(rfqId, numbered, false, base.doc.id);
  }
  for (const entry of itemsByDoc) {
    for (const item of allItems.filter(
      (row) => row.sourceDocumentId === entry.doc.id,
    )) {
      await deleteLineItemRow(rfqId, item.id);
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
  if (!(await claimGroupMerge(groupId))) return;
  const baseDocId = await mergeGroupDocuments(rfqId, groupId);
  await fillMissingItemNumbers(rfqId, true);
  if (baseDocId) await supersedeForDocument(rfqId, baseDocId);
  await refreshRfqAfterDocuments(rfqId);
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
  const usage = emptyTokenUsage();
  try {
    await extractLineItemsFromFile(
      file.path,
      file.originalName,
      (items) => persistExtractedLines(rfqId, documentId, items),
      (percent) => updateDocumentExtractionProgress(rfqId, documentId, percent),
      usage,
      await templateFieldsFor(rfqId),
    );
    if (!(await findRfqDocument(rfqId, documentId))) return;
    await updateDocumentExtractionProgress(
      rfqId,
      documentId,
      100,
      usage,
      file.originalName,
    );
    await updateDocumentExtractionStatus(
      rfqId,
      documentId,
      DOCUMENT_EXTRACTION_STATUSES.COMPLETED,
    );
    await applyHeaderFields(rfqId, documentId, file);
    await finishGroupIfComplete(rfqId, groupId);
  } catch (error) {
    console.error("Group document extraction failed.", error);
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
    await discardFailedDocument(rfqId, documentId, file.path);

    // The rest of the group may already be done; merge without this doc.
    await finishGroupIfComplete(rfqId, groupId);
    await refreshRfqAfterDocuments(rfqId);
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
    const document = await insertRfqDocument({
      rfqId,
      fileName: file.originalName,
      storedName: file.storedName,
      mimeType: file.mimeType,
      documentType: documentTypeFromFile(file.originalName, file.mimeType),
      uploadedBy: user.sub,
      isDraft: false,
      extractionStatus: DOCUMENT_EXTRACTION_STATUSES.RUNNING,
      groupId,
      groupName,
      fileHash: await fileSha256(file.path),
    });
    const duplicateOf = await noteRepeatUpload(rfqId, document, user);
    documents.push({ ...document, duplicateOfDocumentId: duplicateOf });
  }

  await updateRfqStatus(rfqId, RFQ_STATUSES.EXTRACTION);
  await updateRfqProductMatchingStatus(
    rfqId,
    PRODUCT_MATCHING_JOB_STATUSES.NONE,
  );

  // Start extraction for all documents
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const doc = documents[i];
    if (file && doc) {
      void runGroupDocumentExtraction(rfqId, doc.id, groupId, {
        path: file.path,
        originalName: file.originalName,
      });
    }
  }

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

  const result = await deleteDocumentGroup(rfqId, groupId);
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
    (doc) => !doc.isDraft,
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
  await setRfqTemplateRow(rfqId, template.id, template.fields);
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
    const matched = await listActiveLineItems(rfqId);
    const enquiries = await refreshVendorEnquiryPacks(matched, rfqId);
    if (
      enquiries.some((enquiry) => enquiry.status === ENQUIRY_STATUSES.DRAFT)
    ) {
      await updateRfqStatus(rfqId, RFQ_STATUSES.SUPPLIER_ENQUIRY);
    }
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
  const items = await listActiveLineItems(rfqId);
  if (!items.length) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Add or activate line items before starting matching.",
      { code: "LINE_ITEMS_REQUIRED" },
    );
  }
  const fields = await fieldsForRfq(rfq);
  const incomplete = items
    .map((line) => ({
      lineItemId: line.id,
      customerItemNumber: line.customerItemNumber,
      missing: missingRequiredFields(line, fields),
    }))
    .filter((line) => line.missing.length);
  if (incomplete.length) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      `${incomplete.length} line item(s) are missing required fields.`,
      { code: "REQUIRED_FIELDS_MISSING", details: { lines: incomplete } },
    );
  }
  const splitItems = await splitMultiMakerLines(rfqId);
  await updateRfqStatus(rfqId, RFQ_STATUSES.SUPPLIER_IDENTIFICATION);
  await updateRfqProductMatchingStatus(
    rfqId,
    PRODUCT_MATCHING_JOB_STATUSES.RUNNING,
  );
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
      const matched = await listActiveLineItems(rfqId);
      const enquiries = await refreshVendorEnquiryPacks(matched, rfqId);
      if (
        enquiries.some((enquiry) => enquiry.status === ENQUIRY_STATUSES.DRAFT)
      ) {
        await updateRfqStatus(rfqId, RFQ_STATUSES.SUPPLIER_ENQUIRY);
      }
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
  await requireAccessibleRfq(rfqId, user);
  const items = await listLineItems(rfqId);
  const item = items.find((row) => row.id === lineItemId);
  if (!item) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Line item not found.", {
      code: "LINE_ITEM_NOT_FOUND",
    });
  }
  assertLineActive(item);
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
  const latest = await listActiveLineItems(rfqId);
  const rfq = await findRfqById(rfqId);
  if (
    rfq &&
    (rfq.status === RFQ_STATUSES.SUPPLIER_IDENTIFICATION ||
      rfq.status === RFQ_STATUSES.SUPPLIER_ENQUIRY)
  ) {
    const enquiries = await refreshVendorEnquiryPacks(latest, rfqId);
    if (
      enquiries.some((enquiry) => enquiry.status === ENQUIRY_STATUSES.DRAFT)
    ) {
      await updateRfqStatus(rfqId, RFQ_STATUSES.SUPPLIER_ENQUIRY);
    }
  }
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
  await requireAccessibleRfq(rfqId, user);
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
  await requireAccessibleRfq(rfqId, user);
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
  let changed = 0;
  for (const line of lines) {
    const match = (line.supplierMatches ?? []).find(
      (entry) => entry.supplierId === input.supplierId,
    );
    if (!match || match.matchStatus === status) continue;
    await setSupplierMatchStatus(line.id, input.supplierId, status);
    changed += 1;
  }
  if (changed) {
    await refreshEnquiriesAfterSupplierChange(rfqId);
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

const refreshEnquiriesAfterSupplierChange = async (rfqId: number) => {
  const latest = await listActiveLineItems(rfqId);
  const enquiries = await refreshVendorEnquiryPacks(latest, rfqId);
  if (enquiries.some((enquiry) => enquiry.status === ENQUIRY_STATUSES.DRAFT)) {
    await updateRfqStatus(rfqId, RFQ_STATUSES.SUPPLIER_ENQUIRY);
  }
  return latest;
};

export const confirmRfqLineSupplierMatch = async (
  rfqId: number,
  lineItemId: number,
  supplierId: number,
  user: AuthUser,
): Promise<RfqLineItem> => {
  const item = await requireLineOnRfq(rfqId, lineItemId, user);
  await selectLineSupplier(item, supplierId);
  const latest = await refreshEnquiriesAfterSupplierChange(rfqId);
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

export const addRfqLineSupplierMatch = async (
  rfqId: number,
  lineItemId: number,
  supplierId: number,
  user: AuthUser,
): Promise<RfqLineItem> => {
  const item = await requireLineOnRfq(rfqId, lineItemId, user);
  await addManualLineSupplier(item, supplierId);
  const latest = await refreshEnquiriesAfterSupplierChange(rfqId);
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
  const supplier = await createSupplier({
    ...input,
    status: MASTER_STATUSES.ACTIVE,
  });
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
  await addManualLineSupplier(item, supplier.id);
  const latest = await refreshEnquiriesAfterSupplierChange(rfqId);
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

export const createRfqSupplierEnquiries = async (
  rfqId: number,
  user: AuthUser,
): Promise<RfqDetail> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  if (
    rfq.status !== RFQ_STATUSES.SUPPLIER_IDENTIFICATION &&
    rfq.status !== RFQ_STATUSES.SUPPLIER_ENQUIRY
  ) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Select suppliers after matching, before sending enquiries.",
      { code: "RFQ_NOT_READY_FOR_ENQUIRY" },
    );
  }
  const items = await listActiveLineItems(rfqId);
  const enquiries = await buildVendorEnquiries(items, rfqId);
  if (!enquiries.some((enquiry) => enquiry.status === ENQUIRY_STATUSES.DRAFT)) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Selected suppliers already have sent enquiries.",
      { code: "ENQUIRY_ALREADY_SENT" },
    );
  }
  await updateRfqStatus(rfqId, RFQ_STATUSES.SUPPLIER_ENQUIRY);
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "enquiries_created",
      data: { count: enquiries.length },
      createdBy: user.sub,
    });
  } catch {
    // ignore
  }
  return requireDetail(rfqId);
};

/** What each enquiry will send (columns, rows, Excel or not) before sending. */
export const previewRfqSupplierEnquiries = async (
  rfqId: number,
  user: AuthUser,
) => {
  await requireAccessibleRfq(rfqId, user);
  const { contents } = await enquiryContentsForRfq(rfqId);
  return contents.map(({ enquiry, content }) => ({
    enquiryId: enquiry.id,
    supplierId: enquiry.supplierId,
    supplierName: enquiry.supplierName,
    status: enquiry.status,
    ...content,
  }));
};

export const sendRfqSupplierEnquiries = async (
  rfqId: number,
  user: AuthUser,
  enquiryIds: number[],
): Promise<RfqDetail> => {
  const rfq = await requireAccessibleRfq(rfqId, user);
  if (
    rfq.status !== RFQ_STATUSES.SUPPLIER_ENQUIRY &&
    rfq.status !== RFQ_STATUSES.WAITING_FOR_QUOTES
  ) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Create enquiry packs before sending.",
      { code: "RFQ_NOT_IN_ENQUIRY" },
    );
  }
  await sendVendorEnquiries(rfqId, user.sub, enquiryIds);
  try {
    await insertRfqActivity({
      rfqId,
      eventType: "enquiries_sent",
      data: { count: enquiryIds.length, enquiryIds },
      createdBy: user.sub,
    });
  } catch {
    // ignore
  }
  const detail = await requireDetail(rfqId);
  const draftsLeft = (detail.enquiries ?? []).some(
    (enquiry) => enquiry.status === ENQUIRY_STATUSES.DRAFT,
  );
  if (!draftsLeft && rfq.status === RFQ_STATUSES.SUPPLIER_ENQUIRY) {
    await updateRfqStatus(rfqId, RFQ_STATUSES.WAITING_FOR_QUOTES);
    return requireDetail(rfqId);
  }
  return detail;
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
  const removed = await deleteRfqDocumentRow(rfqId, documentId);
  if (!removed) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Document not found.", {
      code: "DOCUMENT_NOT_FOUND",
    });
  }
  await refreshRfqAfterDocuments(rfqId);
  return removed;
};
