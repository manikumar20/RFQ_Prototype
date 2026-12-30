import type { SessionUser } from "@/types/auth";
import { ROLE_LABELS } from "@/constants/roles";
import { ApiError } from "@/services/client";
import type { ApprovalPolicy, ApprovalTask } from "@/types/approvals";

/** Only decides which buttons show; the server checks the authority itself. */
export const mayDecide = (task: ApprovalTask, user: SessionUser | null) =>
  Boolean(user) &&
  task.status === "PENDING" &&
  !task.preparerIds.includes(user!.id) &&
  (task.approverUserId !== null
    ? task.approverUserId === user!.id
    : task.approverRole !== null && user!.role <= task.approverRole);

export const approverLabel = (
  rule: Pick<
    ApprovalPolicy | ApprovalTask,
    "approverRole" | "approverUserId" | "approverUserName"
  >,
) =>
  rule.approverUserId !== null
    ? rule.approverUserName || "One person"
    : rule.approverRole
      ? ROLE_LABELS[rule.approverRole]
      : "";

export const errorMessage = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;
