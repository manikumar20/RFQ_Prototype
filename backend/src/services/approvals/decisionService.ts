import { withTransaction } from "../../db/_shared/index.js";
import { lockApprovalTask, saveDecision } from "../../db/approvals/approvalDb.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import type {
  ApprovalDecision,
  ApprovalPayload,
  ApprovalScope,
  ApprovalTask,
} from "../../types/approvals.js";
import type { AuthUser } from "../../types/auth.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../../types/audit.js";
import { contentHash } from "../../utils/crypto/contentHash.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { applyAwardDecision, currentAwardPayload } from "../quotes/awardService.js";
import { applyEnquiryDecision, currentEnquiryPayload } from "../rfq/enquiryService.js";
import { applyException, currentExceptionPayload } from "../rfq/exceptionService.js";
import { refreshSourcing, shortlistPayload } from "../rfq/sourcingService.js";
import { cancelApproval, requireApprover } from "./approvalService.js";

type Handler = {
  /** The same thing as it is now; null when it no longer exists. */
  current: (task: ApprovalTask) => Promise<ApprovalPayload | null>;
  apply?: (task: ApprovalTask, approved: boolean, user: AuthUser) => Promise<void>;
};

const HANDLERS: Record<ApprovalScope, Handler> = {
  SHORTLIST: {
    current: async (task) => shortlistPayload(await refreshSourcing(task.rfqId, null)),
  },
  ENQUIRY: { current: currentEnquiryPayload, apply: applyEnquiryDecision },
  AWARD: { current: currentAwardPayload, apply: applyAwardDecision },
  EXCEPTION: {
    current: currentExceptionPayload,
    apply: async (task, approved, user) => {
      if (approved) await applyException(task, user);
    },
  },
};

export const decideApproval = async (
  taskId: number,
  input: { decision: ApprovalDecision; reason: string },
  user: AuthUser,
): Promise<ApprovalTask> => {
  const reason = input.reason.trim();
  const outcome = await withTransaction(async () => {
    const task = await lockApprovalTask(taskId);
    if (!task) {
      throw AppError(HTTP_STATUS.NOT_FOUND, "Approval request not found.", {
        code: "APPROVAL_NOT_FOUND",
      });
    }
    const approver = await requireApprover(task, user.sub);
    if (task.status !== "PENDING") {
      throw AppError(HTTP_STATUS.CONFLICT, "This request is no longer open.", {
        code: "APPROVAL_NOT_PENDING",
      });
    }
    if (input.decision === "REJECTED" && !reason) {
      throw AppError(HTTP_STATUS.BAD_REQUEST, "Give a reason for rejecting.", {
        code: "REASON_REQUIRED",
      });
    }
    const handler = HANDLERS[task.scope];
    const current = await handler.current(task);
    if (!current || contentHash(current) !== task.payloadHash) {
      // Returned, not thrown: the cancellation has to be saved.
      await cancelApproval(task, "What was submitted has changed.", null);
      return { changed: true, task };
    }
    await saveDecision(task, input.decision, reason, approver);
    const approved = input.decision === "APPROVED";
    await recordAudit({
      actorId: approver.id,
      action: approved ? AUDIT_ACTIONS.APPROVAL_APPROVED : AUDIT_ACTIONS.APPROVAL_REJECTED,
      entityType: AUDIT_ENTITIES.APPROVAL,
      entityId: task.id,
      rfqId: task.rfqId,
      data: {
        scope: task.scope,
        subject: task.subject,
        payloadHash: task.payloadHash,
        policyId: task.policyId,
        policyVersion: task.policyVersion,
        reason,
      },
    });
    await handler.apply?.(task, approved, user);
    return { changed: false, task: (await lockApprovalTask(taskId))! };
  });
  if (outcome.changed) {
    throw AppError(
      HTTP_STATUS.CONFLICT,
      "This changed after it was submitted, so the request was cancelled. It has to be submitted again.",
      { code: "APPROVAL_CHANGED" },
    );
  }
  return outcome.task;
};
