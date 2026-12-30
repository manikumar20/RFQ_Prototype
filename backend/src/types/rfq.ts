import type { FieldSource } from "./evidence.js";
import type { EnquiryReply } from "./mail.js";
import type {
  ExtraFieldValue,
  LineExtraFields,
  TemplateField,
} from "./templates.js";

export type RfqActiveStatus = "NEW" | "UNASSIGNED" | "ASSIGNED";
export type RfqReservedStatus =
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
export type RfqStatus = RfqActiveStatus | RfqReservedStatus;
export type RfqSource = "MANUAL" | "EMAIL";
export type LineItemActiveStatus = "NEW";
export type LineItemReservedStatus =
  | "VALIDATED"
  | "SUPPLIER_NOT_FOUND"
  | "SUPPLIER_IDENTIFIED"
  | "ENQUIRY_SENT"
  | "WAITING_RESPONSE"
  | "QUOTE_RECEIVED"
  | "DEVIATION_REVIEW"
  | "SELECTED"
  | "NOT_SELECTED"
  | "QUOTED";
export type LineItemStatus = LineItemActiveStatus | LineItemReservedStatus;
export type LineItemInactiveReason =
  | "SUPERSEDED"
  | "DUPLICATE"
  | "NO_BID"
  | "CUSTOMER_SUPPLIED"
  | "MANUAL";
/** Final statuses a user can set on an RFQ. */
export type RfqOutcomeStatus = "COMPLETED" | "CLOSED";
export type RfqActivityType =
  | "rfq_created"
  | "rfq_header_updated"
  | "rfq_assigned"
  | "rfq_unassigned"
  | "rfq_deleted"
  | "source_changed"
  | "status_changed"
  | "product_matching_status_changed"
  | "line_item_added"
  | "line_item_updated"
  | "line_item_deleted"
  | "line_items_superseded"
  | "document_uploaded"
  | "document_reuploaded"
  | "document_group_deleted"
  | "document_header_extracted"
  | "document_extraction_status"
  | "document_extraction_completed"
  | "document_extraction_failed"
  | "group_merge_unpaired"
  | "drafts_committed"
  | "email_fields_extracted"
  | "enquiry_sent"
  | "enquiry_reply_received";

export type DocumentExtractionStatus =
  /** Kept with the RFQ but not read until a user asks for it. */
  | "NOT_STARTED"
  | "PENDING"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED";

export type ProductMatchingJobStatus = "NONE" | "RUNNING" | "COMPLETED";

export type SupplierMatchMethod =
  | "PRODUCT"
  | "LAST_TIME"
  | "MANUFACTURER"
  | "PART"
  | "DESCRIPTION"
  | "MANUAL"
  | "PARENT_OEM"
  | "CATEGORY";

export type SupplierMatchStatus = "SUGGESTED" | "SELECTED" | "UNSELECTED";

export type EnquiryStatus = "DRAFT" | "SENT";

export type LineSupplierMatch = {
  supplierId: number;
  supplierName: string;
  matchMethod: SupplierMatchMethod;
  matchStatus: SupplierMatchStatus;
};

export type SupplierEnquiryItem = {
  lineItemId: number;
  customerItemNumber: string;
  productId: number | null;
  productName: string;
  quantity: string;
  unitOfMeasure: string;
};

export type SupplierEnquiry = {
  id: number;
  rfqId: number;
  supplierId: number;
  supplierName: string;
  status: EnquiryStatus;
  toEmail: string;
  sentAt: string | null;
  items: SupplierEnquiryItem[];
  replies: EnquiryReply[];
};

export type RfqHeaderInput = {
  customerRfqNumber: string;
  customer: string;
  companyName: string;
  deliveryAddress: string;
  receivedDate: string;
  closingDate: string;
  /** HH:MM, read together with closingDate. */
  closingTime: string;
  deliveryDate: string;
  docNumber: string;
  buyerEmail: string;
  deliveryLocation: string;
};

export type LineManufacturerOption = {
  name: string;
  partNumber: string;
};

export type ProductMatchMethod = "NONE" | "SQL" | "CLAUDE" | "MEMORY";
export type ProductMatchStatus = "NONE" | "SUGGESTED" | "CONFIRMED";

export type ProductMatchCandidate = {
  productId: number;
  manufacturerId: number;
  productName: string;
  manufacturerName: string;
  partNumber: string;
  exact: boolean;
};

export type LineProductMatch = {
  optionIndex: number;
  productId: number | null;
  manufacturerId: number | null;
  productName: string;
  manufacturerName: string;
  partNumber: string;
  matchMethod: ProductMatchMethod;
  matchStatus: ProductMatchStatus;
};

export type RfqLineItemInput = {
  customerItemNumber: string;
  description: string;
  productName: string;
  manufacturers: LineManufacturerOption[];
  manufacturer: string;
  partNumber: string;
  quantity: string;
  unitOfMeasure: string;
  currency: string;
  technicalSpecification: string;
  /** Optional template field values; omit to keep what is stored. */
  extraFields?: LineExtraFields;
};

/** A line read from a document, with where each value was found. */
export type ExtractedLineItem = RfqLineItemInput & { sources: FieldSource[] };

export type Rfq = {
  id: number;
  internalId: string;
  customerRfqNumber: string;
  customer: string;
  companyName: string;
  deliveryAddress: string;
  receivedDate: string | null;
  closingDate: string | null;
  closingTime: string;
  deliveryDate: string | null;
  docNumber: string;
  buyerEmail: string;
  deliveryLocation: string;
  emailSubject: string;
  emailReceivedAt: string | null;
  assignedUserId: number | null;
  assignedUserName: string | null;
  assignedAt: string | null;
  assignedByName: string | null;
  createdByName: string | null;
  status: RfqStatus;
  productMatchingStatus: ProductMatchingJobStatus;
  source: RfqSource;
  createdAt: string;
  updatedAt: string;
  tokenUsage: number | null;
  tokenCost: number | null;
  activeLineCount: number;
  inactiveLineCount: number;
  /** Null until a template is chosen or the first document is uploaded. */
  templateId: number | null;
  templateName: string;
  /** Frozen copy of the template's fields used for this RFQ's extraction. */
  templateFields: TemplateField[];
  /** RFQ-level values read from the documents, keyed by catalogue key (level RFQ). */
  headerFields: Record<string, ExtraFieldValue>;
};

export type RfqLineItem = {
  id: number;
  rfqId: number;
  customerItemNumber: string;
  description: string;
  productName: string;
  manufacturers: LineManufacturerOption[];
  manufacturer: string;
  partNumber: string;
  quantity: string;
  unitOfMeasure: string;
  currency: string;
  technicalSpecification: string;
  status: LineItemStatus;
  isDraft: boolean;
  sourceDocumentId: number | null;
  parentLineId: number | null;
  isActive: boolean;
  inactiveReason: LineItemInactiveReason | "";
  supersededBy: number | null;
  deactivatedAt: string | null;
  extraFields: LineExtraFields;
  /** Labels of the template's required fields that are empty on this line. */
  missingRequiredFields?: string[];
  /** Quantity and unit problems a person should look at. */
  problems?: string[];
  createdAt: string;
  productMatches: LineProductMatch[];
  supplierMatches: LineSupplierMatch[];
};

export type RfqStatusEvent = {
  status: RfqStatus;
  changedAt: string;
};

export type RfqActivityEvent = {
  eventType: string;
  data: Record<string, unknown>;
  createdAt: string;
  inputTokens: number | null;
  outputTokens: number | null;
  tokenUsage: number | null;
  tokenCost: number | null;
};

export type RfqDetail = Rfq & {
  lineItems: RfqLineItem[];
  documents: RfqDocument[];
  sources?: RfqSourceSnapshot[];
  enquiries: SupplierEnquiry[];
  statusHistory: RfqStatusEvent[];
  activityLog?: RfqActivityEvent[];
  totalTokenUsage?: number;
  totalTokenCost?: number;
  totalQuantity?: number;
};

export type RfqDocument = {
  id: number;
  rfqId: number;
  fileName: string;
  storedName: string;
  mimeType: string;
  documentType: string;
  uploadedAt: string;
  uploadedByName: string;
  isDraft: boolean;
  extractionStatus: DocumentExtractionStatus;
  extractionProgress: number;
  extractedLineCount: number;
  activeLineCount: number;
  fileHash: string;
  /** Set on upload responses when the same file was already on this RFQ. */
  duplicateOfDocumentId?: number | null;
  groupId: string | null;
  groupName: string;
  /** nth upload of the same file name on this RFQ. */
  version: number;
  sourceSnapshotId: number | null;
  /** Why the last extraction failed. */
  extractionError: string;
  extractionWarnings: string[];
  /** Line count the document itself states; null when it does not. */
  expectedLineCount: number | null;
};

/** The unchangeable record of an email or form this RFQ came from. */
export type RfqSourceSnapshot = {
  id: number;
  relation: "ORIGINAL" | "FOLLOW_UP";
  source: RfqSource;
  provider: string;
  rawReference: string;
  hash: string;
  subject: string;
  fromAddress: string;
  attachments: SourceAttachment[];
  hasRawFile: boolean;
  receivedAt: string | null;
  capturedAt: string;
};

export type SourceAttachment = {
  name: string;
  contentType: string;
  size: number;
  hash: string;
  /** False when it was not saved as a document; `note` says why. */
  saved: boolean;
  note: string;
};

export type RfqCreateResult = {
  created: boolean;
  rfq: RfqDetail;
};

/** Same header fields as the manual form; the received date comes from the email. */
export type EmailRfqInput = Omit<RfqHeaderInput, "receivedDate"> & {
  emailSubject: string;
  emailReceivedAt: string | null;
};

export type RfqListQuery = {
  view?: "unassigned" | "assigned" | "history";
  status?: RfqStatus | "";
  assignedUserId?: string;
  q?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number | string;
  pageSize?: number | string;
  sort?: "created" | "activity";
};

export type RfqListResult = {
  items: Rfq[];
  total: number;
  page: number;
  pageSize: number;
};

export type User = {
  id: number;
  name: string;
  email: string;
  role: number;
};
