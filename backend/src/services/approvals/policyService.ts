import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/_shared/index.js";
import {
  insertPolicy,
  listActivePolicies,
  retirePolicy,
} from "../../db/approvals/approvalDb.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import { findUserById } from "../../db/auth/authDb.js";
import type { ApprovalPolicyInput } from "../../types/approvals.js";
import type { AuthUser } from "../../types/auth.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../../types/audit.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";

const notFound = () =>
  AppError(HTTP_STATUS.NOT_FOUND, "Approval rule not found.", { code: "RULE_NOT_FOUND" });

/** Two rules for the same case would make it unclear who approves. */
const assertNoOverlap = async (input: ApprovalPolicyInput) => {
  const clash = (await listActivePolicies(input.scope)).find(
    (rule) =>
      rule.policyKey !== input.policyKey &&
      rule.category.toUpperCase() === input.category.toUpperCase() &&
      (rule.minValue === null && rule.maxValue === null) ===
        (input.minValue === null && input.maxValue === null) &&
      rule.currency.toUpperCase() === input.currency.toUpperCase() &&
      (rule.minValue ?? -Infinity) < (input.maxValue ?? Infinity) &&
      (input.minValue ?? -Infinity) < (rule.maxValue ?? Infinity),
  );
  if (clash) {
    throw AppError(HTTP_STATUS.CONFLICT, "Another rule already covers this case.", {
      code: "RULE_OVERLAP",
    });
  }
};

export const savePolicy = (input: ApprovalPolicyInput, user: AuthUser) =>
  withTransaction(async () => {
    if (input.approverUserId !== null && !(await findUserById(input.approverUserId))) {
      throw AppError(HTTP_STATUS.BAD_REQUEST, "The approver does not exist.", {
        code: "APPROVER_NOT_FOUND",
      });
    }
    await assertNoOverlap(input);
    const policyKey = input.policyKey ?? randomUUID();
    const old = input.policyKey ? await retirePolicy(policyKey) : undefined;
    if (input.policyKey && !old) throw notFound();
    if (old && old.scope !== input.scope) {
      throw AppError(HTTP_STATUS.BAD_REQUEST, "A rule cannot change what it is for.", {
        code: "RULE_SCOPE_FIXED",
      });
    }
    const version = (old?.version ?? 0) + 1;
    const id = await insertPolicy(policyKey, version, input, user.sub);
    await recordAudit({
      actorId: user.sub,
      action: AUDIT_ACTIONS.APPROVAL_POLICY_SAVED,
      entityType: AUDIT_ENTITIES.APPROVAL_POLICY,
      entityId: id,
      data: { ...input, policyKey, version },
    });
    return listActivePolicies();
  });

/** Work the rule covered can no longer be approved until another rule does. */
export const removePolicy = (policyKey: string, user: AuthUser) =>
  withTransaction(async () => {
    const old = await retirePolicy(policyKey);
    if (!old) throw notFound();
    await recordAudit({
      actorId: user.sub,
      action: AUDIT_ACTIONS.APPROVAL_POLICY_REMOVED,
      entityType: AUDIT_ENTITIES.APPROVAL_POLICY,
      entityId: policyKey,
      data: { version: old.version, scope: old.scope },
    });
    return listActivePolicies();
  });
