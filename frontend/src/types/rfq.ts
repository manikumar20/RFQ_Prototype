import type { UserRole } from "@/constants/roles";
import type {
  EnquiryTerms,
  EnquiryVersionStatus,
  ReplyAttachment,
} from "@/types/approvals";
import type {
  DocumentExtractionStatus,
  EnquiryStatus,
  LineItemInactiveReason,
  LineItemStatus,
  MasterStatus,
  SupplierApprovalStatus,
  ProductMatchingJobStatus,
  ProductMatchMethod,
  ProductMatchStatus,
  RfqSource,
  RfqStatus,
  SupplierMatchMethod,
  SupplierMatchStatus,
  SupplierType,
} from "@/constants/rfq";
import type {
  ExtraFieldValue,
  LineExtraFields,
  TemplateField,
} from "@/types/templates";

export type User = {
  id: number;
  name: string;
  email: string;
  role: UserRole;
};

export type UserInput = {
  name: string;
  email: string;
  role: UserRole;
  password?: string;
};

export type Rfq = {
  id: number;
  internalId: string;
  customerRfqNumber: string;
  customer: string;
  companyName?: string;
  deliveryAddress?: string;
  receivedDate: string | null;
  closingDate: string | null;
  closingTime?: string;
  deliveryDate: string | null;
  docNumber: string;
  buyerEmail?: string;
  deliveryLocation?: string;
  emailSubject: string;
  emailReceivedAt: string | null;
  assignedUserId: number | null;
  assignedUserName: string | null;
  assignedAt?: string | null;
  assignedByName?: string | null;
  createdByName?: string | null;
  status: RfqStatus;
  productMatchingStatus?: ProductMatchingJobStatus;
  source: RfqSource;
  createdAt: string;
  updatedAt?: string | null;
  tokenUsage?: number | null;
  tokenCost?: number | null;
  /** Active / inactive (superseded, no-bid...) non-draft line counts. */
  activeLineCount?: number;
  inactiveLineCount?: number;
  /** Template chosen for the RFQ; null until chosen or first upload (Default). */
  templateId?: number | null;
  templateName?: string;
  /** Frozen copy of the template's fields used for this RFQ. */
  templateFields?: TemplateField[];
  /** RFQ-level values read from documents, keyed by RFQ catalogue key. */
  headerFields?: Record<string, ExtraFieldValue>;
};

export type LineManufacturerOption = {
  name: string;
  partNumber: string;
};

export type LineProductMatch = {
  optionIndex: number;
  productId: number | null;
  manufacturerId: number | null;
  productName: string;
  manufacturerName: string;
  partNumber: string;
  /** MEMORY: same customer material code confirmed on an earlier RFQ. */
  matchMethod: ProductMatchMethod;
  matchStatus: ProductMatchStatus;
};

export type LineSupplierMatch = {
  supplierId: number;
  supplierName: string;
  matchMethod: SupplierMatchMethod;
  /** UNSELECTED: unticked by the user; kept on the line, left out of enquiries. */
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

export type EnquiryReply = {
  id: number;
  enquiryId: number;
  fromEmail: string;
  subject: string;
  bodyText: string;
  aiSummary: string;
  receivedAt: string | null;
  /** Arrived after the deadline the supplier was given. */
  isLate: boolean;
  /** The newer reply that replaces this one. */
  supersededBy: number | null;
  attachments: ReplyAttachment[];
};

export type SupplierEnquiry = {
  id: number;
  rfqId: number;
  supplierId: number;
  supplierName: string;
  status: EnquiryStatus;
  toEmail?: string;
  sentAt?: string | null;
  items: SupplierEnquiryItem[];
  replies?: EnquiryReply[];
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
  isDraft?: boolean;
  sourceDocumentId?: number | null;
  parentLineId?: number | null;
  /** Inactive lines are skipped by matching, enquiries and totals. */
  isActive?: boolean;
  inactiveReason?: LineItemInactiveReason | "";
  /** The newer line (from a re-upload) that replaced this one. */
  supersededBy?: number | null;
  deactivatedAt?: string | null;
  /** Values of the template's optional fields, keyed by catalogue key. */
  extraFields?: LineExtraFields;
  /** Labels of required template fields that are empty on this line. */
  missingRequiredFields?: string[];
  createdAt?: string;
  productMatches?: LineProductMatch[];
  supplierMatches?: LineSupplierMatch[];
};

export type { LineItemInactiveReason };

/** An unchangeable record of what the RFQ was created from. */
export type RfqSourceSnapshot = {
  id: number;
  relation: "ORIGINAL" | "FOLLOW_UP";
  source: RfqSource;
  subject: string;
  fromAddress: string;
  attachments: { name: string; saved: boolean; note: string }[];
  hasRawFile: boolean;
  receivedAt: string | null;
};

export type RfqDocument = {
  /** 2 or more when a file with the same name was added again. */
  version?: number;
  /** Why the document could not be read. */
  extractionError?: string;
  extractionWarnings?: string[];
  id: number;
  rfqId: number;
  fileName: string;
  documentType: string;
  uploadedAt: string;
  uploadedByName: string;
  isDraft?: boolean;
  extractionStatus?: DocumentExtractionStatus;
  extractionProgress?: number;
  extractedLineCount?: number;
  /** Lines from this document that are still active. */
  activeLineCount?: number;
  /** Upload responses only: the same file was already on this RFQ. */
  duplicateOfDocumentId?: number | null;
  groupId?: string | null;
  groupName?: string;
};

export type RfqStatusEvent = {
  status: RfqStatus;
  changedAt: string;
};

export type RfqActivityEvent = {
  eventType: string;
  data: Record<string, unknown>;
  createdAt: string;
  tokenUsage: number | null;
  tokenCost: number | null;
};

export type RfqDetail = Rfq & {
  lineItems: RfqLineItem[];
  documents: RfqDocument[];
  sources?: RfqSourceSnapshot[];
  enquiries?: SupplierEnquiry[];
  statusHistory?: RfqStatusEvent[];
  activityLog?: RfqActivityEvent[];
  /** Sum of active lines' quantities. */
  totalQuantity?: number;
};

export type RfqCreateResult = RfqDetail & {
  created: boolean;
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

export type Supplier = {
  id: number;
  name: string;
  supplierType: SupplierType;
  country: string;
  region: string;
  isManufacturer: boolean;
  manufacturerId: number | null;
  manufacturerName: string | null;
  website: string;
  email: string;
  status: MasterStatus;
  approvalStatus: SupplierApprovalStatus;
};

export type SupplierCertificateInput = {
  type: string;
  number: string;
  issuer: string;
  /** Null when not known. */
  validFrom: string | null;
  expiryDate: string | null;
};

export type SupplierCertificate = SupplierCertificateInput & {
  id: number;
  documentName: string;
};

/** Something the supplier cannot supply. */
export type SupplierRestriction = {
  type: "CATEGORY" | "REGION";
  value: string;
  reason: string;
};

export type CertificateImportReport = {
  created: number;
  updated: number;
  errors: { line: number; message: string }[];
};

export type SupplierInput = {
  approvalStatus: SupplierApprovalStatus;
  name: string;
  supplierType: SupplierType;
  country: string;
  region: string;
  isManufacturer: boolean;
  manufacturerId: number | null;
  website: string;
  email: string;
  status: MasterStatus;
};

export type Manufacturer = {
  id: number;
  name: string;
  country: string;
  canSellDirectly: boolean;
  notes: string;
  status: MasterStatus;
  /** Main maker this one is grouped under (another spelling / subsidiary). */
  parentId?: number | null;
  parentName?: string | null;
};

export type ManufacturerInput = {
  name: string;
  country: string;
  canSellDirectly: boolean;
  notes: string;
  status: MasterStatus;
  /** Omit to keep the current group; null removes it. */
  parentId?: number | null;
};

/** What a supplier sells: used by supplier matching. */
export type SupplierCapabilities = {
  manufacturers: {
    manufacturerId: number;
    manufacturerName: string;
    sparesAuthorized: boolean;
  }[];
  categories: string[];
};

export type SupplierCapabilitiesInput = {
  manufacturers: { manufacturerId: number; sparesAuthorized: boolean }[];
  categories: string[];
};

/** One version of a supplier enquiry, as it will be (or was) emailed. */
export type EnquiryPreview = {
  enquiryId: number;
  versionId: number;
  version: number;
  versionStatus: EnquiryVersionStatus;
  toEmail: string;
  subject: string;
  deadline: string | null;
  terms: EnquiryTerms;
  supplierId: number;
  supplierName: string;
  status: EnquiryStatus;
  columns: { key: string; label: string }[];
  rows: string[][];
  fixedColumnCount: number;
  /** True when the full table goes as an Excel attachment. */
  attachment: boolean;
};

export type ProductManufacturerLink = {
  manufacturerId: number;
  manufacturerName: string;
  partNumber: string;
};

export type ProductSupplierLink = {
  supplierId: number;
  supplierName: string;
};

export type ProductManufacturerInput = {
  manufacturerId: number;
  partNumber: string;
};

export type Product = {
  id: number;
  partDescription: string;
  category: string;
  model: string;
  technicalSpecification: string;
  status: MasterStatus;
  manufacturerName: string;
  partNumber: string;
  manufacturerCount: number;
  supplierCount: number;
  manufacturers: ProductManufacturerLink[];
  suppliers: ProductSupplierLink[];
};

export type ProductInput = {
  partDescription: string;
  category: string;
  model: string;
  technicalSpecification: string;
  status: MasterStatus;
  manufacturers: ProductManufacturerInput[];
  supplierIds: number[];
};

export type ListResponse<T> = {
  items: T[];
};

export type PagedListResponse<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};
