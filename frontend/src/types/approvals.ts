import type { UserRole } from "@/constants/roles";

export type ApprovalScope = "SHORTLIST" | "ENQUIRY" | "AWARD" | "EXCEPTION";
export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type ApprovalView = "waiting" | "requested" | "decided";

export type ShortlistPayload = {
  lines: {
    lineItemId: number;
    item: string;
    description: string;
    quantity: string;
    unitOfMeasure: string;
    suppliers: {
      supplierId: number;
      supplierName: string;
      result: EligibilityResult | null;
      reasons: string[];
      exceptionTaskId: number | null;
    }[];
  }[];
};

export type EnquiryPayload = {
  version: number;
  supplierName: string;
  toEmail: string;
  deadline: string | null;
  terms: EnquiryTerms;
  columns: string[];
  rows: string[][];
};

export type ExceptionPayload = {
  kind: "SUPPLIER" | "FIELD";
  lineItemId: number;
  item: string;
  description: string;
  justification: string;
  supplierId?: number;
  supplierName?: string;
  blockedBecause?: string[];
  fieldKey?: string;
  fieldLabel?: string;
};

export type ApprovalTask = {
  id: number;
  rfqId: number;
  rfqInternalId: string;
  scope: ApprovalScope;
  title: string;
  /** What is approved; its shape depends on the scope. */
  payload: Record<string, unknown>;
  policyVersion: number;
  approverRole: UserRole | null;
  approverUserId: number | null;
  approverUserName: string;
  requestedByName: string;
  preparerIds: number[];
  dueAt: string;
  status: ApprovalStatus;
  decidedByName: string;
  decidedAt: string | null;
  reason: string;
  createdAt: string;
};

export type ApprovalPolicyInput = {
  policyKey?: string;
  scope: ApprovalScope;
  /** Empty: every category. */
  category: string;
  minValue: number | null;
  maxValue: number | null;
  currency: string;
  approverRole: UserRole | null;
  approverUserId: number | null;
};

export type ApprovalPolicy = Required<ApprovalPolicyInput> & {
  id: number;
  version: number;
  approverUserName: string;
  isPlaceholder: boolean;
};

export type EligibilityResult = "ELIGIBLE" | "REVIEW" | "BLOCKED";

export type SupplierEligibility = {
  lineItemId: number;
  supplierId: number;
  result: EligibilityResult;
  reasons: { code: string; result: EligibilityResult; message: string }[];
  /** 0 to 100. */
  score: number | null;
  /** Each 0 to 1; null when there is nothing to judge it by. */
  components: Record<
    "matchTier" | "certificates" | "region" | "responseRate",
    number | null
  >;
};

export type EnquiryTerms = {
  deliveryTerms: string;
  paymentTerms: string;
  quoteValidityDays: number | null;
  notes: string;
};

export type EnquiryVersionStatus =
  | "DRAFT"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "SENT"
  | "SUPERSEDED";

export type OutboxStatus =
  | "QUEUED"
  | "SENDING"
  | "UNKNOWN"
  | "SENT"
  | "FAILED"
  | "CANCELLED";

export type EnquiryState = {
  enquiryId: number;
  current: {
    version: number;
    status: EnquiryVersionStatus;
    toEmail: string;
    deadline: string | null;
    terms: EnquiryTerms;
    sentAt: string | null;
  };
  versionCount: number;
  task: ApprovalTask | null;
  delivery: {
    status: OutboxStatus;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: string;
    lastError: string;
  } | null;
};

export type SourcingView = {
  eligibility: SupplierEligibility[];
  /** Newest first. */
  exceptions: ApprovalTask[];
  shortlist: { task: ApprovalTask | null; approved: boolean; canSubmit: boolean };
  escalations: { lineItemId: number | null; note: string }[];
  enquiries: EnquiryState[];
};

export type ReplyAttachment = {
  id: number;
  fileName: string;
  version: number;
  size: number;
  /** False when the file was refused; `note` says why. */
  saved: boolean;
  note: string;
};

export type TriageItem = {
  id: number;
  mailboxName: string;
  fromEmail: string;
  subject: string;
  bodyText: string;
  receivedAt: string | null;
  reason: string;
  attachments: ReplyAttachment[];
  enquiries: {
    enquiryId: number;
    internalId: string;
    supplierName: string;
    toEmail: string;
    suggested: boolean;
  }[];
};
