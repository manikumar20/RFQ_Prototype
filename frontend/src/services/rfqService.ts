import { apiDownload, apiOpenPdf, apiRequest } from "@/services/client";
import type {
  EnquiryPreview,
  PagedListResponse,
  Rfq,
  RfqCreateResult,
  RfqDetail,
  RfqDocument,
  RfqHeaderInput,
  RfqLineItem,
  RfqLineItemInput,
  Supplier,
  SupplierInput,
} from "@/types/rfq";
import {
  RFQ_API_VIEW_ASSIGNED,
  RFQ_PAGE_SIZE,
  RFQ_QUEUE_VIEWS,
  type LineItemDeactivateReason,
  type RfqListSort,
  type RfqOutcome,
  type RfqQueueView,
} from "@/constants/rfq";

export type RfqListView = RfqQueueView;

export type RfqListQuery = {
  view: RfqListView;
  status?: string;
  assignedUserId?: string;
  q?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
  sort?: RfqListSort;
};

const queryString = (query: RfqListQuery) => {
  const params = new URLSearchParams();
  params.set(
    "view",
    query.view === RFQ_QUEUE_VIEWS.MINE ? RFQ_API_VIEW_ASSIGNED : query.view,
  );
  if (query.status) params.set("status", query.status);
  if (query.assignedUserId) params.set("assignedUserId", query.assignedUserId);
  if (query.q) params.set("q", query.q);
  if (query.dateFrom) params.set("dateFrom", query.dateFrom);
  if (query.dateTo) params.set("dateTo", query.dateTo);
  if (query.sort) params.set("sort", query.sort);
  params.set("page", String(query.page ?? 1));
  params.set("pageSize", String(query.pageSize ?? RFQ_PAGE_SIZE));
  return params.toString();
};

export const listRfqs = (query: RfqListQuery) =>
  apiRequest<PagedListResponse<Rfq>>(`/rfqs?${queryString(query)}`);

export const getRfq = (rfqId: string) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}`);

export const createRfq = (input: RfqHeaderInput) =>
  apiRequest<RfqCreateResult>("/rfqs", { method: "POST", body: input });

export const updateRfq = (rfqId: string, input: RfqHeaderInput) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}`, { method: "PATCH", body: input });

export const deleteRfq = (rfqId: string) =>
  apiRequest<void>(`/rfqs/${rfqId}`, { method: "DELETE" });

export const setRfqOutcome = (rfqId: string, status: RfqOutcome) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}/outcome`, {
    method: "POST",
    body: { status },
  });

export const assignRfq = (rfqId: string, assignedUserId: number | null) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}/assign`, {
    method: "POST",
    body: { assignedUserId },
  });

export const assignRfqs = (rfqIds: number[], assignedUserId: number) =>
  apiRequest<{ assigned: number }>("/rfqs/assign", {
    method: "POST",
    body: { rfqIds, assignedUserId },
  });

export const createLineItem = (rfqId: string, input: RfqLineItemInput) =>
  apiRequest<RfqLineItem>(`/rfqs/${rfqId}/line-items`, {
    method: "POST",
    body: input,
  });

export const updateLineItem = (
  rfqId: string,
  lineItemId: number,
  input: RfqLineItemInput,
) =>
  apiRequest<RfqLineItem>(`/rfqs/${rfqId}/line-items/${lineItemId}`, {
    method: "PATCH",
    body: input,
  });

export const deleteLineItem = (rfqId: string, lineItemId: number) =>
  apiRequest<void>(`/rfqs/${rfqId}/line-items/${lineItemId}`, {
    method: "DELETE",
  });

export const startProductMatching = (rfqId: string) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}/product-match/start`, {
    method: "POST",
  });

export const confirmLineProductMatch = (
  rfqId: string,
  lineItemId: number,
  optionIndex: number,
) =>
  apiRequest<RfqLineItem>(
    `/rfqs/${rfqId}/line-items/${lineItemId}/product-match/confirm`,
    { method: "POST", body: { optionIndex } },
  );

export const confirmLineSupplierMatch = (
  rfqId: string,
  lineItemId: number,
  supplierId: number,
) =>
  apiRequest<RfqLineItem>(
    `/rfqs/${rfqId}/line-items/${lineItemId}/supplier-match/confirm`,
    { method: "POST", body: { supplierId } },
  );

/**
 * Admin only. Creates a supplier from the Suppliers tab, links it to the
 * line's catalogue product and ticks it on the line.
 */
export const createLineSupplier = (
  rfqId: string,
  lineItemId: number,
  input: SupplierInput,
) =>
  apiRequest<{ supplier: Supplier; lineItem: RfqLineItem }>(
    `/rfqs/${rfqId}/line-items/${lineItemId}/suppliers`,
    { method: "POST", body: input },
  );

/** Ticks or unticks one supplier on many lines at once; returns the whole RFQ. */
export const setSupplierSelection = (
  rfqId: string,
  input: { supplierId: number; lineItemIds: number[]; selected: boolean },
) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}/supplier-selection`, {
    method: "PUT",
    body: input,
  });

export const addLineSupplierMatch = (
  rfqId: string,
  lineItemId: number,
  supplierId: number,
) =>
  apiRequest<RfqLineItem>(
    `/rfqs/${rfqId}/line-items/${lineItemId}/supplier-match`,
    { method: "POST", body: { supplierId } },
  );

export const createSupplierEnquiries = (rfqId: string) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}/enquiries`, { method: "POST" });

export const sendSupplierEnquiries = (rfqId: string, enquiryIds: number[]) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}/enquiries/send`, {
    method: "POST",
    body: { enquiryIds },
  });

/** Preview of what each enquiry will email (columns, rows, Excel or not). */
export const previewSupplierEnquiries = (rfqId: string) =>
  apiRequest<EnquiryPreview[]>(`/rfqs/${rfqId}/enquiries/preview`);

/**
 * Choose the RFQ's template. If lines were already extracted the server answers
 * 409 TEMPLATE_CHANGE_NEEDS_REEXTRACT unless reextract is true (re-runs every document).
 */
export const chooseRfqTemplate = (
  rfqId: string,
  templateId: number,
  reextract = false,
) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}/template`, {
    method: "PUT",
    body: { templateId, reextract },
  });

/**
 * Switch a line (and its split options) active / inactive. Inactive lines are
 * skipped by matching and enquiries. Returns the full RFQ detail.
 */
export const setLineItemActive = (
  rfqId: string,
  lineItemId: number,
  isActive: boolean,
  reason?: LineItemDeactivateReason,
) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}/line-items/${lineItemId}/active`, {
    method: "PATCH",
    body: isActive ? { isActive } : { isActive, ...(reason ? { reason } : {}) },
  });

export const extractRfqEmailBody = (rfqId: string, text: string) =>
  apiRequest<RfqDocument>(`/rfqs/${rfqId}/email-body`, {
    method: "POST",
    body: { text },
  });

export const uploadRfqDocument = (rfqId: string, file: File) => {
  const body = new FormData();
  body.append("file", file);
  return apiRequest<RfqDocument>(`/rfqs/${rfqId}/documents`, {
    method: "POST",
    body,
  });
};

export const downloadRfqDocument = (
  rfqId: string,
  documentId: number,
  fileName: string,
) => apiDownload(`/rfqs/${rfqId}/documents/${documentId}/download`, fileName);

/** Opens a PDF at the page; other file types are downloaded. */
export const openRfqDocument = (
  rfqId: string,
  documentId: number,
  fileName: string,
  page: number | null,
) =>
  fileName.toLowerCase().endsWith(".pdf")
    ? apiOpenPdf(`/rfqs/${rfqId}/documents/${documentId}/download`, page)
    : downloadRfqDocument(rfqId, documentId, fileName);

/** Reads a document that failed, or that was kept without being read. */
export const extractRfqDocument = (rfqId: string, documentId: number) =>
  apiRequest<RfqDetail>(`/rfqs/${rfqId}/documents/${documentId}/extract`, {
    method: "POST",
  });

export const downloadSourceEmail = (rfqId: string, sourceId: number) =>
  apiDownload(`/rfqs/${rfqId}/sources/${sourceId}/email`, "Original email.eml");

export const deleteRfqDocument = (rfqId: string, documentId: number) =>
  apiRequest<{ deletedLineCount: number }>(
    `/rfqs/${rfqId}/documents/${documentId}`,
    { method: "DELETE" },
  );

export const uploadRfqDocumentGroup = (rfqId: string, files: File[]) => {
  const body = new FormData();
  files.forEach((file) => body.append("files", file));
  return apiRequest<RfqDocument[]>(`/rfqs/${rfqId}/documents/group`, {
    method: "POST",
    body,
  });
};

export const deleteRfqDocumentGroup = (rfqId: string, groupId: string) =>
  apiRequest<{ deletedDocCount: number; deletedLineCount: number }>(
    `/rfqs/${rfqId}/documents/group/${groupId}`,
    { method: "DELETE" },
  );
