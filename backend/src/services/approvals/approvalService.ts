import { APPROVAL_DUE_DAYS } from "../../config/businessRules.js";
import {
  findApprovalTask,
  insertApprovalTask,
  latestApprovalTask,
  listActivePolicies,
  markTaskCancelled,
} from "../../db/approvals/approvalDb.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import { findUserById } from "../../db/auth/authDb.js";
import type { AuthUser } from "../../types/auth.js";
import {
  APPROVAL_STATUSES,
  type ApprovalPayload,
  type ApprovalScope,
  type ApprovalTask,
} from "../../types/approvals.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../../types/audit.js";
import { contentHash } from "../../utils/crypto/contentHash.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { choosePolicy, type PolicyFacts } from "./approvalPolicy.js";

const DAY_MS = 86_400_000;

/** Call inside withTransaction(), together with the change it belongs to. */
export const cancelApproval = async (task: ApprovalTask, reason: string, actorId: number | null) => {
  if (!(await markTaskCancelled(task.id, reason))) return;
  await recordAudit({
    actorId,
    action: AUDIT_ACTIONS.APPROVAL_CANCELLED,
    entityType: AUDIT_ENTITIES.APPROVAL,
    entityId: task.id,
    rfqId: task.rfqId,
    data: { scope: task.scope, subject: task.subject, wasStatus: task.status, reason },
  });
};

/** Asks for approval of exactly this payload. Call inside withTransaction(). */
export const requestApproval = async (input: {
  rfqId: number;
  scope: ApprovalScope;
  subject: string;
  title: string;
  payload: ApprovalPayload;
  facts: PolicyFacts;
  /** Others who prepared it, besides the requester. */
  preparerIds?: number[];
  user: AuthUser;
}): Promise<ApprovalTask> => {
  const policy = choosePolicy(await listActivePolicies(input.scope), input.facts);
  const payloadHash = contentHash(input.payload);
  const open = await latestApprovalTask(input.scope, input.subject);
  if (
    open &&
    open.payloadHash === payloadHash &&
    (open.status === APPROVAL_STATUSES.PENDING || open.status === APPROVAL_STATUSES.APPROVED)
  ) {
    throw AppError(
      HTTP_STATUS.CONFLICT,
      open.status === APPROVAL_STATUSES.PENDING
        ? "This is already waiting for approval."
        : "This is already approved.",
      { code: "APPROVAL_EXISTS" },
    );
  }
  if (open) await cancelApproval(open, "Replaced by a newer request.", input.user.sub);
  const id = await insertApprovalTask({
    ...input,
    payloadHash,
    policy,
    requestedBy: input.user.sub,
    preparerIds: [...new Set([input.user.sub, ...(input.preparerIds ?? [])])],
    dueAt: new Date(Date.now() + APPROVAL_DUE_DAYS * DAY_MS),
  });
  await recordAudit({
    actorId: input.user.sub,
    action: AUDIT_ACTIONS.APPROVAL_REQUESTED,
    entityType: AUDIT_ENTITIES.APPROVAL,
    entityId: id,
    rfqId: input.rfqId,
    data: {
      scope: input.scope,
      subject: input.subject,
      payloadHash,
      policyId: policy.id,
      policyVersion: policy.version,
    },
  });
  return (await findApprovalTask(id))!;
};

/**
 * The approval that covers exactly this payload, or undefined. Everything that
 * needs an approval asks here, at the moment it acts.
 */
export const validApproval = async (
  scope: ApprovalScope,
  subject: string,
  payload: ApprovalPayload,
): Promise<ApprovalTask | undefined> => {
  const task = await latestApprovalTask(scope, subject);
  return task?.status === APPROVAL_STATUSES.APPROVED &&
    task.payloadHash === contentHash(payload)
    ? task
    : undefined;
};

/** Cancels the open or approved request when it no longer matches the facts. */
export const cancelIfChanged = async (
  scope: ApprovalScope,
  subject: string,
  payload: ApprovalPayload | null,
  actorId: number | null,
) => {
  const task = await latestApprovalTask(scope, subject);
  if (!task || task.status === "CANCELLED" || task.status === "REJECTED") return;
  if (payload && contentHash(payload) === task.payloadHash) return;
  await cancelApproval(task, "What was submitted has changed.", actorId);
};

const forbidden = (message: string, code: string) =>
  AppError(HTTP_STATUS.FORBIDDEN, message, { code });

/** Throws unless this person may decide this request. */
export const requireApprover = async (task: ApprovalTask, userId: number) => {
  // Read again: the role in a sign-in token may be out of date.
  const user = await findUserById(userId);
  const allowed =
    user &&
    (task.approverUserId !== null
      ? task.approverUserId === user.id
      : task.approverRole !== null && user.role <= task.approverRole);
  if (!allowed) {
    throw forbidden("You are not an approver for this request.", "NOT_AN_APPROVER");
  }
  if (task.preparerIds.includes(user.id)) {
    throw forbidden("You cannot approve work you prepared.", "SELF_APPROVAL");
  }
  return user;
};
