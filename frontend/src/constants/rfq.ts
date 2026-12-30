import type { ItemScope } from "@/types/templates";

export const RFQ_STATUSES = {
  NEW: "NEW",
  UNASSIGNED: "UNASSIGNED",
  ASSIGNED: "ASSIGNED",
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
} as const satisfies Record<string, RfqStatus>;

export type RfqStatus =
  | "NEW"
  | "UNASSIGNED"
  | "ASSIGNED"
  | "EXTRACTION"
  | "REVIEW"
  | "SUPPLIER_IDENTIFICATION"
  | "SUPPLIER_ENQUIRY"
  | "WAITING_FOR_QUOTES"
  | "SUPPLIER_SELECTION"
  | "COMMERCIAL"
  | "QUOTE_READY"
  | "QUOTE_SUBMITTED"
  | "COMPLETED"
  | "CLOSED";

export const RFQ_STATUS_TONE: Record<RfqStatus, string> = {
  NEW: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200",
  UNASSIGNED:
    "bg-zinc-200 text-zinc-700 dark:bg-zinc-500/25 dark:text-zinc-200",
  ASSIGNED:
    "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200",
  EXTRACTION:
    "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200",
  REVIEW:
    "bg-orange-100 text-orange-900 dark:bg-orange-500/20 dark:text-orange-200",
  SUPPLIER_IDENTIFICATION:
    "bg-cyan-100 text-cyan-900 dark:bg-cyan-500/20 dark:text-cyan-200",
  SUPPLIER_ENQUIRY:
    "bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-200",
  WAITING_FOR_QUOTES:
    "bg-yellow-200 text-yellow-900 dark:bg-yellow-500/25 dark:text-yellow-100",
  SUPPLIER_SELECTION:
    "bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-200",
  COMMERCIAL:
    "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200",
  QUOTE_READY:
    "bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-200",
  QUOTE_SUBMITTED:
    "bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200",
  COMPLETED:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200",
  CLOSED: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200",
};

export const RFQ_STATUS_LABELS: Record<RfqStatus, string> = {
  NEW: "New",
  UNASSIGNED: "Unassigned",
  ASSIGNED: "Assigned",
  EXTRACTION: "Extraction",
  REVIEW: "Review",
  SUPPLIER_IDENTIFICATION: "Supplier identification",
  SUPPLIER_ENQUIRY: "Supplier enquiry",
  WAITING_FOR_QUOTES: "Waiting for quotes",
  SUPPLIER_SELECTION: "Supplier selection",
  COMMERCIAL: "Commercial",
  QUOTE_READY: "Quote ready",
  QUOTE_SUBMITTED: "Quote submitted",
  COMPLETED: "Completed",
  CLOSED: "Closed",
};

/** What has to happen next at each stage. */
export const NEXT_ACTIONS: Record<RfqStatus, string> = {
  NEW: "Assign a buyer",
  UNASSIGNED: "Assign a buyer",
  ASSIGNED: "Add documents or line items",
  EXTRACTION: "Wait for extraction",
  REVIEW: "Verify the specification",
  SUPPLIER_IDENTIFICATION: "Approve the supplier shortlist",
  SUPPLIER_ENQUIRY: "Approve and send enquiries",
  WAITING_FOR_QUOTES: "Check the quotes received",
  SUPPLIER_SELECTION: "Compare bids and award",
  COMMERCIAL: "",
  QUOTE_READY: "",
  QUOTE_SUBMITTED: "",
  COMPLETED: "",
  CLOSED: "",
};

/** Whole days between today and the closing date, in words. */
export const closesIn = (closingDate: string | null) => {
  if (!closingDate) return "—";
  const [year = 0, month = 1, day = 1] = closingDate.slice(0, 10).split("-").map(Number);
  const now = new Date();
  const days = Math.round(
    (Date.UTC(year, month - 1, day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000,
  );
  if (days === 0) return "Today";
  const count = `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"}`;
  return days > 0 ? `In ${count}` : `${count} overdue`;
};

export const rfqDocumentsLocked = (status: RfqStatus) =>
  status === RFQ_STATUSES.SUPPLIER_IDENTIFICATION ||
  status === RFQ_STATUSES.SUPPLIER_ENQUIRY ||
  status === RFQ_STATUSES.WAITING_FOR_QUOTES ||
  status === RFQ_STATUSES.SUPPLIER_SELECTION ||
  status === RFQ_STATUSES.COMMERCIAL ||
  status === RFQ_STATUSES.QUOTE_READY ||
  status === RFQ_STATUSES.QUOTE_SUBMITTED ||
  status === RFQ_STATUSES.COMPLETED ||
  status === RFQ_STATUSES.CLOSED;

export const RFQ_STATUS_FILTERS: RfqStatus[] = [
  RFQ_STATUSES.NEW,
  RFQ_STATUSES.UNASSIGNED,
  RFQ_STATUSES.ASSIGNED,
  RFQ_STATUSES.EXTRACTION,
  RFQ_STATUSES.REVIEW,
  RFQ_STATUSES.SUPPLIER_IDENTIFICATION,
  RFQ_STATUSES.SUPPLIER_ENQUIRY,
  RFQ_STATUSES.WAITING_FOR_QUOTES,
  RFQ_STATUSES.SUPPLIER_SELECTION,
  RFQ_STATUSES.COMMERCIAL,
  RFQ_STATUSES.QUOTE_READY,
  RFQ_STATUSES.QUOTE_SUBMITTED,
  RFQ_STATUSES.COMPLETED,
  RFQ_STATUSES.CLOSED,
];

export const RFQ_DETAIL_TABS = {
  DETAILS: "details",
  LINES: "lines",
  DOCS: "docs",
  REVIEW: "review",
  SUPPLIERS: "suppliers",
  ENQUIRIES: "enquiries",
  QUOTES: "quotes",
} as const satisfies Record<string, RfqDetailTab>;

export type RfqDetailTab =
  | "details"
  | "lines"
  | "docs"
  | "review"
  | "suppliers"
  | "enquiries"
  | "quotes";

/** Query-string param holding the open tab. */
export const RFQ_DETAIL_TAB_PARAM = "tab";

export const RFQ_DETAIL_TAB_ITEMS: { id: RfqDetailTab; label: string }[] = [
  { id: RFQ_DETAIL_TABS.DETAILS, label: "Details" },
  { id: RFQ_DETAIL_TABS.DOCS, label: "Documents" },
  { id: RFQ_DETAIL_TABS.LINES, label: "Line items" },
  { id: RFQ_DETAIL_TABS.REVIEW, label: "Spec review" },
  { id: RFQ_DETAIL_TABS.SUPPLIERS, label: "Suppliers" },
  { id: RFQ_DETAIL_TABS.ENQUIRIES, label: "Enquiries" },
  { id: RFQ_DETAIL_TABS.QUOTES, label: "Quotes & award" },
];

const RFQ_STATUS_ORDER: Record<RfqStatus, number> = {
  NEW: 0,
  UNASSIGNED: 0,
  ASSIGNED: 1,
  EXTRACTION: 2,
  REVIEW: 3,
  SUPPLIER_IDENTIFICATION: 4,
  SUPPLIER_ENQUIRY: 5,
  WAITING_FOR_QUOTES: 6,
  SUPPLIER_SELECTION: 7,
  COMMERCIAL: 8,
  QUOTE_READY: 9,
  QUOTE_SUBMITTED: 10,
  COMPLETED: 11,
  CLOSED: 12,
};

/** Final statuses an RFQ can be set to by hand. */
export type RfqOutcome = "COMPLETED" | "CLOSED";

export const rfqIsFinished = (status: RfqStatus) =>
  status === RFQ_STATUSES.COMPLETED || status === RFQ_STATUSES.CLOSED;

export const rfqAssigneeRequired = (status: RfqStatus) =>
  rfqStatusReached(status, RFQ_STATUSES.REVIEW);

export const rfqStatusReached = (status: RfqStatus, minimum: RfqStatus) => {
  if (status === RFQ_STATUSES.CLOSED) return false;
  if (status === RFQ_STATUSES.COMPLETED) return true;
  return RFQ_STATUS_ORDER[status] >= RFQ_STATUS_ORDER[minimum];
};

/** activityLog eventType values the UI reads. */
export const RFQ_ACTIVITY_EVENT_TYPES = {
  DOCUMENT_EXTRACTION_COMPLETED: "document_extraction_completed",
} as const;

export const RFQ_SOURCES = {
  MANUAL: "MANUAL",
  EMAIL: "EMAIL",
} as const satisfies Record<string, RfqSource>;

export type RfqSource = "MANUAL" | "EMAIL";

export const RFQ_SOURCE_LABELS: Record<RfqSource, string> = {
  MANUAL: "Manual",
  EMAIL: "Email",
};

export const DOCUMENT_EXTRACTION_STATUSES = {
  /** Kept with the RFQ but not read, e.g. from a follow-up email. */
  NOT_STARTED: "NOT_STARTED",
  PENDING: "PENDING",
  RUNNING: "RUNNING",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
} as const satisfies Record<string, DocumentExtractionStatus>;

export type DocumentExtractionStatus =
  | "NOT_STARTED"
  | "PENDING"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED";

/**
 * One name per line item field everywhere in the RFQ (list headers, forms,
 * Suppliers and Enquiries), matching the template field catalogue.
 */
export const LINE_FIELD_LABELS = {
  LINE_NO: "Line No.",
  PRODUCT_NAME: "Product Name",
  DESCRIPTION: "Short Description",
  QUANTITY: "Quantity",
  UOM: "Unit of Measure",
  CURRENCY: "Currency",
  TECHNICAL_SPECIFICATION: "Technical Specification",
  MANUFACTURERS: "Manufacturers",
  MANUFACTURER: "Manufacturer",
  PART_NUMBER: "Part Number",
  SUPPLIERS: "Suppliers",
  ACTIVE: "Active",
} as const;

export const RFQ_PAGE_SIZE = 30;

export const RFQ_PAGE_SIZE_OPTIONS = [10, 30, 50, 100];

/** Page size for loading a master list into a picker. */
export const LOOKUP_PAGE_SIZE = 100;

/** RFQ detail refresh while extraction or matching runs, and while waiting for quotes. */
export const RFQ_POLL_ACTIVE_MS = 500;
export const RFQ_POLL_IDLE_MS = 8000;

export const LINE_ITEM_STATUS = {
  NEW: "NEW",
} as const satisfies Record<string, LineItemStatus>;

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

export type ProductMatchingJobStatus = "NONE" | "RUNNING" | "COMPLETED";

export type ProductMatchStatus = "NONE" | "SUGGESTED" | "CONFIRMED";

export const PRODUCT_MATCH_STATUS_LABELS: Record<ProductMatchStatus, string> = {
  NONE: "No match",
  SUGGESTED: "Suggested",
  CONFIRMED: "Confirmed",
};

export const SUPPLIER_MATCH_METHODS = {
  PRODUCT: "PRODUCT",
  LAST_TIME: "LAST_TIME",
  MANUFACTURER: "MANUFACTURER",
  PART: "PART",
  DESCRIPTION: "DESCRIPTION",
  MANUAL: "MANUAL",
  /** Spares channel of the parent equipment's maker (Part / Partial items). */
  PARENT_OEM: "PARENT_OEM",
  /** Supplier covers the item's category (last fallback). */
  CATEGORY: "CATEGORY",
} as const satisfies Record<string, SupplierMatchMethod>;

export type SupplierMatchMethod =
  | "PRODUCT"
  | "LAST_TIME"
  | "MANUFACTURER"
  | "PART"
  | "DESCRIPTION"
  | "MANUAL"
  | "PARENT_OEM"
  | "CATEGORY";

export const SUPPLIER_MATCH_METHOD_LABELS: Record<SupplierMatchMethod, string> =
  {
    PRODUCT: "Product",
    LAST_TIME: "Last time",
    MANUFACTURER: "Manufacturer",
    PART: "Part number",
    DESCRIPTION: "Description",
    MANUAL: "Manual",
    PARENT_OEM: "OEM spares",
    CATEGORY: "Category",
  };

export const PRODUCT_MATCH_METHODS = {
  NONE: "NONE",
  SQL: "SQL",
  CLAUDE: "CLAUDE",
  /** Same customer material code confirmed on an earlier RFQ. */
  MEMORY: "MEMORY",
} as const satisfies Record<string, ProductMatchMethod>;

export type ProductMatchMethod = "NONE" | "SQL" | "CLAUDE" | "MEMORY";

export const PRODUCT_MATCH_METHOD_LABELS: Record<ProductMatchMethod, string> = {
  NONE: "None",
  SQL: "Exact",
  CLAUDE: "AI",
  MEMORY: "Customer code",
};

export const LINE_ITEM_INACTIVE_REASONS = {
  SUPERSEDED: "SUPERSEDED",
  DUPLICATE: "DUPLICATE",
  NO_BID: "NO_BID",
  CUSTOMER_SUPPLIED: "CUSTOMER_SUPPLIED",
  MANUAL: "MANUAL",
} as const satisfies Record<string, LineItemInactiveReason>;

export type LineItemInactiveReason =
  | "SUPERSEDED"
  | "DUPLICATE"
  | "NO_BID"
  | "CUSTOMER_SUPPLIED"
  | "MANUAL";

export const LINE_ITEM_INACTIVE_REASON_LABELS: Record<
  LineItemInactiveReason,
  string
> = {
  SUPERSEDED: "Replaced by re-upload",
  DUPLICATE: "Duplicate",
  NO_BID: "Not quoting",
  CUSTOMER_SUPPLIED: "Customer supplied",
  MANUAL: "Set inactive",
};

/** Reasons a user can pick; SUPERSEDED is only set by re-uploads. */
export type LineItemDeactivateReason =
  | "DUPLICATE"
  | "NO_BID"
  | "CUSTOMER_SUPPLIED"
  | "MANUAL";

export const LINE_ITEM_DEACTIVATE_REASONS = [
  { value: LINE_ITEM_INACTIVE_REASONS.DUPLICATE, label: "Duplicate" },
  { value: LINE_ITEM_INACTIVE_REASONS.NO_BID, label: "Not quoting" },
  {
    value: LINE_ITEM_INACTIVE_REASONS.CUSTOMER_SUPPLIED,
    label: "Customer supplied",
  },
  { value: LINE_ITEM_INACTIVE_REASONS.MANUAL, label: "Other" },
] as const satisfies readonly {
  value: LineItemDeactivateReason;
  label: string;
}[];

export const ITEM_SCOPE_LABELS: Record<ItemScope, string> = {
  FULL: "Full",
  PARTIAL: "Partial",
  PART: "Part",
};

export const SUPPLIER_MATCH_STATUSES = {
  SUGGESTED: "SUGGESTED",
  /** Ticked: the supplier gets this line in its enquiry. */
  SELECTED: "SELECTED",
  /** Unticked: kept on the line, left out of enquiries. */
  UNSELECTED: "UNSELECTED",
} as const satisfies Record<string, SupplierMatchStatus>;

export type SupplierMatchStatus = "SUGGESTED" | "SELECTED" | "UNSELECTED";

export const SUPPLIER_MATCH_STATUS_LABELS: Record<SupplierMatchStatus, string> =
  {
    SUGGESTED: "Suggested",
    SELECTED: "Selected",
    UNSELECTED: "Not selected",
  };

export const ENQUIRY_STATUSES = {
  DRAFT: "DRAFT",
  SENT: "SENT",
} as const satisfies Record<string, EnquiryStatus>;

export type EnquiryStatus = "DRAFT" | "SENT";


/**
 * Where an active line stands in the enquiry process. NO_MATCH: no supplier
 * ticked. READY: ticked, nothing sent. PARTLY_SENT: sent to some ticked
 * suppliers. SENT: sent to every ticked supplier.
 */
export type LineEnquiryState = "NO_MATCH" | "READY" | "PARTLY_SENT" | "SENT";

export const LINE_ENQUIRY_STATES = {
  NO_MATCH: "NO_MATCH",
  READY: "READY",
  PARTLY_SENT: "PARTLY_SENT",
  SENT: "SENT",
} as const satisfies Record<string, LineEnquiryState>;

export const LINE_ENQUIRY_STATE_LABELS: Record<LineEnquiryState, string> = {
  NO_MATCH: "No Catalogue Match",
  READY: "Not sent yet",
  PARTLY_SENT: "Partly sent",
  SENT: "Sent",
};

export const LINE_ENQUIRY_STATE_TONE: Record<LineEnquiryState, string> = {
  NO_MATCH: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200",
  READY: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200",
  PARTLY_SENT:
    "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
  SENT: "bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-200",
};

/** Enquiry status filter on the Suppliers tab. */
export type LineProgressFilter =
  "ALL" | "MATCHED" | "SENT" | "PENDING" | "NO_MATCH";

export const LINE_PROGRESS_FILTERS = {
  ALL: "ALL",
  MATCHED: "MATCHED",
  SENT: "SENT",
  PENDING: "PENDING",
  NO_MATCH: "NO_MATCH",
} as const satisfies Record<string, LineProgressFilter>;

export const LINE_PROGRESS_FILTER_LABELS: Record<LineProgressFilter, string> = {
  ALL: "All line items",
  MATCHED: "Matched",
  SENT: "Sent",
  PENDING: "Pending",
  NO_MATCH: "No Catalogue Match",
};

/** Which line states each progress filter counts and shows. */
export const LINE_PROGRESS_FILTER_STATES: Record<
  LineProgressFilter,
  LineEnquiryState[]
> = {
  ALL: ["NO_MATCH", "READY", "PARTLY_SENT", "SENT"],
  MATCHED: ["READY", "PARTLY_SENT", "SENT"],
  SENT: ["SENT"],
  PENDING: ["READY", "PARTLY_SENT"],
  NO_MATCH: ["NO_MATCH"],
};

export type LineItemStatus = "NEW";

export const MASTER_STATUSES = {
  ACTIVE: "ACTIVE",
  INACTIVE: "INACTIVE",
} as const satisfies Record<string, MasterStatus>;

export type MasterStatus = "ACTIVE" | "INACTIVE";

export const MASTER_STATUS_LABELS: Record<MasterStatus, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
};

export const SUPPLIER_APPROVAL_STATUSES = {
  APPROVED: "APPROVED",
  PROVISIONAL: "PROVISIONAL",
  BLOCKED: "BLOCKED",
} as const satisfies Record<string, SupplierApprovalStatus>;

export type SupplierApprovalStatus = "APPROVED" | "PROVISIONAL" | "BLOCKED";

export const SUPPLIER_APPROVAL_LABELS: Record<SupplierApprovalStatus, string> = {
  APPROVED: "Approved",
  PROVISIONAL: "Provisional",
  BLOCKED: "Blocked",
};

export const SUPPLIER_TYPES = {
  LOCAL: "LOCAL",
  GLOBAL: "GLOBAL",
} as const satisfies Record<string, SupplierType>;

export type SupplierType = "LOCAL" | "GLOBAL";

export const SUPPLIER_TYPE_LABELS: Record<SupplierType, string> = {
  LOCAL: "Local",
  GLOBAL: "Global",
};

export const RFQ_QUEUE_VIEWS = {
  UNASSIGNED: "unassigned",
  MINE: "mine",
  HISTORY: "history",
} as const satisfies Record<string, RfqQueueView>;

export type RfqQueueView = "unassigned" | "mine" | "history";

/** API `view` value for the signed-in user's queue (the "mine" page). */
export const RFQ_API_VIEW_ASSIGNED = "assigned";

export const RFQ_LIST_SORTS = {
  CREATED: "created",
  ACTIVITY: "activity",
} as const satisfies Record<string, RfqListSort>;

export type RfqListSort = "created" | "activity";
