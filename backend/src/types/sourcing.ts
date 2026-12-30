import type { ApprovalTask } from "./approvals.js";
import type { EnquiryContent } from "../services/mail/enquiryContent.js";

export const ELIGIBILITY = {
  ELIGIBLE: "ELIGIBLE",
  REVIEW: "REVIEW",
  BLOCKED: "BLOCKED",
} as const;
export type EligibilityResult = (typeof ELIGIBILITY)[keyof typeof ELIGIBILITY];

export type EligibilityReason = {
  code: string;
  result: EligibilityResult;
  message: string;
};

/** 0 to 1; null when there is nothing to judge it by. */
export type ScoreComponents = {
  matchTier: number | null;
  certificates: number | null;
  region: number | null;
  responseRate: number | null;
};

export type SupplierEligibility = {
  lineItemId: number;
  supplierId: number;
  result: EligibilityResult;
  reasons: EligibilityReason[];
  /** 0 to 100. */
  score: number | null;
  components: ScoreComponents;
  checkedAt: string;
};

export type EnquiryTerms = {
  deliveryTerms: string;
  paymentTerms: string;
  quoteValidityDays: number | null;
  notes: string;
};

export const ENQUIRY_VERSION_STATUSES = {
  DRAFT: "DRAFT",
  PENDING_APPROVAL: "PENDING_APPROVAL",
  APPROVED: "APPROVED",
  SENT: "SENT",
  SUPERSEDED: "SUPERSEDED",
} as const;
export type EnquiryVersionStatus =
  (typeof ENQUIRY_VERSION_STATUSES)[keyof typeof ENQUIRY_VERSION_STATUSES];

export type EnquiryVersion = {
  id: number;
  enquiryId: number;
  version: number;
  toEmail: string;
  content: EnquiryContent;
  /** ISO time. */
  deadline: string | null;
  terms: EnquiryTerms;
  attachments: { name: string }[];
  contentHash: string;
  status: EnquiryVersionStatus;
  approvalTaskId: number | null;
  createdBy: number | null;
  createdAt: string;
  sentAt: string | null;
};

export const OUTBOX_STATUSES = {
  QUEUED: "QUEUED",
  SENDING: "SENDING",
  UNKNOWN: "UNKNOWN",
  SENT: "SENT",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
} as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[keyof typeof OUTBOX_STATUSES];

export type OutboxAction = {
  id: number;
  rfqId: number;
  enquiryId: number;
  enquiryVersionId: number;
  approvalTaskId: number;
  payloadHash: string;
  idempotencyKey: string;
  status: OutboxStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  lastError: string;
  createdBy: number;
};

export type SourcingView = {
  eligibility: SupplierEligibility[];
  /** Supplier and field exceptions, newest first. */
  exceptions: ApprovalTask[];
  shortlist: {
    /** Latest request, whatever its status. */
    task: ApprovalTask | null;
    /** Approved, and nothing has changed since. */
    approved: boolean;
    canSubmit: boolean;
  };
  /** Lines without any supplier that may be used. */
  escalations: { lineItemId: number | null; note: string }[];
  enquiries: {
    enquiryId: number;
    current: EnquiryVersion;
    versionCount: number;
    task: ApprovalTask | null;
    delivery: Pick<
      OutboxAction,
      "status" | "attempts" | "maxAttempts" | "nextAttemptAt" | "lastError"
    > | null;
  }[];
};
