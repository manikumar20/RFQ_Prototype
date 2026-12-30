import { apiRequest } from "@/services/client";
import type {
  ApprovalPolicy,
  ApprovalPolicyInput,
  ApprovalTask,
  ApprovalView,
} from "@/types/approvals";
import type { ListResponse } from "@/types/rfq";

export const listApprovals = (view: ApprovalView) =>
  apiRequest<ListResponse<ApprovalTask>>(`/approvals?view=${view}`);

export const getWorkCounts = () =>
  apiRequest<{ approvals: number; replies: number }>("/approvals/counts");

export const decideApproval = (
  taskId: number,
  decision: "APPROVED" | "REJECTED",
  reason: string,
) =>
  apiRequest<ApprovalTask>(`/approvals/${taskId}/decision`, {
    method: "POST",
    body: { decision, reason },
  });

export const listPolicies = () =>
  apiRequest<ListResponse<ApprovalPolicy>>("/approvals/policies");

export const savePolicy = (input: ApprovalPolicyInput) =>
  apiRequest<ListResponse<ApprovalPolicy>>("/approvals/policies", {
    method: "PUT",
    body: input,
  });

export const removePolicy = (policyKey: string) =>
  apiRequest<ListResponse<ApprovalPolicy>>(
    `/approvals/policies/${encodeURIComponent(policyKey)}`,
    { method: "DELETE" },
  );
