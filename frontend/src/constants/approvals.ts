import type {
  ApprovalScope,
  ApprovalStatus,
  EligibilityResult,
  EnquiryVersionStatus,
  OutboxStatus,
  SupplierEligibility,
} from "@/types/approvals";

export const APPROVAL_SCOPE_LABELS: Record<ApprovalScope, string> = {
  SHORTLIST: "Supplier shortlist",
  ENQUIRY: "Enquiry",
  EXCEPTION: "Exception",
  AWARD: "Award",
};

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  PENDING: "Waiting for approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

export const ELIGIBILITY_LABELS: Record<EligibilityResult, string> = {
  ELIGIBLE: "Eligible",
  REVIEW: "Review",
  BLOCKED: "Blocked",
};

export const SCORE_COMPONENT_LABELS: Record<
  keyof SupplierEligibility["components"],
  string
> = {
  matchTier: "Match",
  certificates: "Certificates",
  region: "Region",
  responseRate: "Past replies",
};

export const VERSION_STATUS_LABELS: Record<EnquiryVersionStatus, string> = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Waiting for approval",
  APPROVED: "Approved",
  SENT: "Sent",
  SUPERSEDED: "Replaced",
};

export const DELIVERY_LABELS: Record<OutboxStatus, string> = {
  QUEUED: "Waiting to be sent",
  SENDING: "Sending",
  UNKNOWN: "Checking whether it was sent",
  SENT: "Delivered to the mail server",
  FAILED: "Not sent",
  CANCELLED: "Sending stopped",
};

const GOOD = "bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-200";
const WAIT = "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200";
const BAD = "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200";
const PLAIN = "bg-muted text-muted-foreground";

/** Colour of every status above. */
export const STATE_TONES: Record<
  ApprovalStatus | EligibilityResult | EnquiryVersionStatus | OutboxStatus,
  string
> = {
  APPROVED: GOOD,
  ELIGIBLE: GOOD,
  SENT: GOOD,
  PENDING: WAIT,
  PENDING_APPROVAL: WAIT,
  REVIEW: WAIT,
  QUEUED: WAIT,
  SENDING: WAIT,
  UNKNOWN: WAIT,
  BLOCKED: BAD,
  REJECTED: BAD,
  FAILED: BAD,
  CANCELLED: PLAIN,
  DRAFT: PLAIN,
  SUPERSEDED: PLAIN,
};

/** The email may still go out, or its result is not known yet. */
export const DELIVERY_OPEN: OutboxStatus[] = ["QUEUED", "SENDING", "UNKNOWN"];
