import type { UserRole } from "./auth.js";

export const APPROVAL_SCOPES = {
  SHORTLIST: "SHORTLIST",
  ENQUIRY: "ENQUIRY",
  AWARD: "AWARD",
  EXCEPTION: "EXCEPTION",
} as const;
export type ApprovalScope = (typeof APPROVAL_SCOPES)[keyof typeof APPROVAL_SCOPES];

export const APPROVAL_STATUSES = {
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[keyof typeof APPROVAL_STATUSES];
export type ApprovalDecision = "APPROVED" | "REJECTED";

export type ApprovalPayload = Record<string, unknown>;

export type ApprovalPolicy = {
  id: number;
  policyKey: string;
  version: number;
  scope: ApprovalScope;
  /** Empty: every category. */
  category: string;
  minValue: number | null;
  maxValue: number | null;
  currency: string;
  approverRole: UserRole | null;
  approverUserId: number | null;
  approverUserName: string;
  isPlaceholder: boolean;
};

export type ApprovalPolicyInput = Pick<
  ApprovalPolicy,
  | "scope"
  | "category"
  | "minValue"
  | "maxValue"
  | "currency"
  | "approverRole"
  | "approverUserId"
> & { policyKey?: string };

export type ApprovalTask = {
  id: number;
  rfqId: number;
  rfqInternalId: string;
  scope: ApprovalScope;
  subject: string;
  title: string;
  payload: ApprovalPayload;
  payloadHash: string;
  policyId: number;
  policyVersion: number;
  approverRole: UserRole | null;
  approverUserId: number | null;
  approverUserName: string;
  requestedBy: number;
  requestedByName: string;
  preparerIds: number[];
  dueAt: string;
  status: ApprovalStatus;
  decidedByName: string;
  decidedAt: string | null;
  reason: string;
  createdAt: string;
};
