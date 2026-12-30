import type {
  DocumentExtractionStatus,
  EnquiryStatus,
  LineItemActiveStatus,
  LineItemInactiveReason,
  LineItemReservedStatus,
  ProductMatchingJobStatus,
  ProductMatchMethod,
  ProductMatchStatus,
  RfqActiveStatus,
  RfqActivityType,
  RfqReservedStatus,
  RfqSource,
  SupplierMatchMethod,
  SupplierMatchStatus,
} from "../../types/rfq.js";

/** Active statuses — used for create / assign transitions and list filters */
export const RFQ_ACTIVE_STATUSES = {
  NEW: "NEW",
  UNASSIGNED: "UNASSIGNED",
  ASSIGNED: "ASSIGNED",
} as const satisfies Record<string, RfqActiveStatus>;

/** Reserved RFQ statuses — store on the RFQ later; do not enable transitions yet */
export const RFQ_RESERVED_STATUSES = {
  EXTRACTION: "EXTRACTION",
  REVIEW: "REVIEW",
  SUPPLIER_IDENTIFICATION: "SUPPLIER_IDENTIFICATION",
  SUPPLIER_ENQUIRY: "SUPPLIER_ENQUIRY",
  WAITING_FOR_QUOTES: "WAITING_FOR_QUOTES",
  SUPPLIER_SELECTION: "SUPPLIER_SELECTION",
  COMMERCIAL: "COMMERCIAL",
  QUOTE_READY: "QUOTE_READY",
  QUOTE_SUBMITTED: "QUOTE_SUBMITTED",
  COMPLETED: "COMPLETED",
  CLOSED: "CLOSED",
} as const satisfies Record<string, RfqReservedStatus>;

export const RFQ_STATUSES = {
  ...RFQ_ACTIVE_STATUSES,
  ...RFQ_RESERVED_STATUSES,
} as const;

export const rfqDocumentsLocked = (status: string) =>
  status === RFQ_STATUSES.SUPPLIER_IDENTIFICATION ||
  status === RFQ_STATUSES.SUPPLIER_ENQUIRY ||
  status === RFQ_STATUSES.WAITING_FOR_QUOTES ||
  status === RFQ_STATUSES.SUPPLIER_SELECTION ||
  status === RFQ_STATUSES.COMMERCIAL ||
  status === RFQ_STATUSES.QUOTE_READY ||
  status === RFQ_STATUSES.QUOTE_SUBMITTED ||
  status === RFQ_STATUSES.COMPLETED ||
  status === RFQ_STATUSES.CLOSED;

export const RFQ_SOURCES = {
  MANUAL: "MANUAL",
  EMAIL: "EMAIL",
} as const satisfies Record<string, RfqSource>;

export const DOCUMENT_EXTRACTION_STATUSES = {
  NOT_STARTED: "NOT_STARTED",
  PENDING: "PENDING",
  RUNNING: "RUNNING",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
} as const satisfies Record<string, DocumentExtractionStatus>;

/** Active line-item status */
export const LINE_ITEM_ACTIVE_STATUSES = {
  NEW: "NEW",
} as const satisfies Record<string, LineItemActiveStatus>;

export const documentTypeFromFile = (fileName: string, mimeType: string) => {
  const dot = fileName.lastIndexOf(".");
  const ext = dot < 0 ? "" : fileName.slice(dot).toLowerCase();
  if (ext === ".pdf" || mimeType === "application/pdf") return "PDF";
  if (ext === ".doc" || ext === ".docx") return "Word";
  if (ext === ".xls" || ext === ".xlsx") return "Excel";
  if (
    ext === ".png" ||
    ext === ".jpg" ||
    ext === ".jpeg" ||
    ext === ".tif" ||
    ext === ".tiff" ||
    ext === ".webp"
  ) {
    return "Image";
  }
  return "File";
};

/** Reserved line-item statuses — do not enable transitions yet */
export const LINE_ITEM_RESERVED_STATUSES = {
  VALIDATED: "VALIDATED",
  SUPPLIER_NOT_FOUND: "SUPPLIER_NOT_FOUND",
  SUPPLIER_IDENTIFIED: "SUPPLIER_IDENTIFIED",
  ENQUIRY_SENT: "ENQUIRY_SENT",
  WAITING_RESPONSE: "WAITING_RESPONSE",
  QUOTE_RECEIVED: "QUOTE_RECEIVED",
  DEVIATION_REVIEW: "DEVIATION_REVIEW",
  SELECTED: "SELECTED",
  NOT_SELECTED: "NOT_SELECTED",
  QUOTED: "QUOTED",
} as const satisfies Record<string, LineItemReservedStatus>;

export const LINE_ITEM_STATUSES = {
  ...LINE_ITEM_ACTIVE_STATUSES,
  ...LINE_ITEM_RESERVED_STATUSES,
} as const;

/** Why a line item is inactive. SUPERSEDED is set by re-uploads; the rest by users. */
export const LINE_ITEM_INACTIVE_REASONS = {
  SUPERSEDED: "SUPERSEDED",
  DUPLICATE: "DUPLICATE",
  NO_BID: "NO_BID",
  CUSTOMER_SUPPLIED: "CUSTOMER_SUPPLIED",
  MANUAL: "MANUAL",
} as const satisfies Record<string, LineItemInactiveReason>;

export const PRODUCT_MATCH_METHODS = {
  NONE: "NONE",
  SQL: "SQL",
  CLAUDE: "CLAUDE",
  /** Customer material code confirmed for this product on an earlier RFQ. */
  MEMORY: "MEMORY",
} as const satisfies Record<string, ProductMatchMethod>;

export const PRODUCT_MATCH_STATUSES = {
  NONE: "NONE",
  SUGGESTED: "SUGGESTED",
  CONFIRMED: "CONFIRMED",
} as const satisfies Record<string, ProductMatchStatus>;

export const PRODUCT_MATCHING_JOB_STATUSES = {
  NONE: "NONE",
  RUNNING: "RUNNING",
  COMPLETED: "COMPLETED",
} as const satisfies Record<string, ProductMatchingJobStatus>;

export const SUPPLIER_MATCH_METHODS = {
  PRODUCT: "PRODUCT",
  LAST_TIME: "LAST_TIME",
  MANUFACTURER: "MANUFACTURER",
  PART: "PART",
  DESCRIPTION: "DESCRIPTION",
  MANUAL: "MANUAL",
  /** Spares channel of the parent equipment's maker (Part / Partial items). */
  PARENT_OEM: "PARENT_OEM",
  /** Supplier covers the item's category; last fallback. */
  CATEGORY: "CATEGORY",
} as const satisfies Record<string, SupplierMatchMethod>;

export const SUPPLIER_MATCH_STATUSES = {
  SUGGESTED: "SUGGESTED",
  /** Ticked: the supplier gets this line in its enquiry. */
  SELECTED: "SELECTED",
  /** Unticked by the user: kept on the line, left out of enquiries. */
  UNSELECTED: "UNSELECTED",
} as const satisfies Record<string, SupplierMatchStatus>;

export const ENQUIRY_STATUSES = {
  DRAFT: "DRAFT",
  SENT: "SENT",
} as const satisfies Record<string, EnquiryStatus>;

/** event_type values written to rfq_activity_logs. */
export const RFQ_ACTIVITY_TYPES = {
  RFQ_CREATED: "rfq_created",
  RFQ_HEADER_UPDATED: "rfq_header_updated",
  RFQ_ASSIGNED: "rfq_assigned",
  RFQ_UNASSIGNED: "rfq_unassigned",
  RFQ_DELETED: "rfq_deleted",
  SOURCE_CHANGED: "source_changed",
  STATUS_CHANGED: "status_changed",
  PRODUCT_MATCHING_STATUS_CHANGED: "product_matching_status_changed",
  LINE_ITEM_ADDED: "line_item_added",
  LINE_ITEM_UPDATED: "line_item_updated",
  LINE_ITEM_DELETED: "line_item_deleted",
  LINE_ITEMS_SUPERSEDED: "line_items_superseded",
  DOCUMENT_UPLOADED: "document_uploaded",
  DOCUMENT_REUPLOADED: "document_reuploaded",
  DOCUMENT_GROUP_DELETED: "document_group_deleted",
  DOCUMENT_HEADER_EXTRACTED: "document_header_extracted",
  DOCUMENT_EXTRACTION_STATUS: "document_extraction_status",
  DOCUMENT_EXTRACTION_COMPLETED: "document_extraction_completed",
  DOCUMENT_EXTRACTION_FAILED: "document_extraction_failed",
  GROUP_MERGE_UNPAIRED: "group_merge_unpaired",
  DRAFTS_COMMITTED: "drafts_committed",
  EMAIL_FIELDS_EXTRACTED: "email_fields_extracted",
  ENQUIRY_SENT: "enquiry_sent",
  ENQUIRY_REPLY_RECEIVED: "enquiry_reply_received",
} as const satisfies Record<string, RfqActivityType>;
