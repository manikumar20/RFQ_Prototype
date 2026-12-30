import type { Request, Response } from "express";
import {
  countDecidableTasks,
  listActivePolicies,
  listDecidableTasks,
  listDecidedTasks,
  listRequestedTasks,
} from "../../db/approvals/approvalDb.js";
import { getAuthUser } from "../../middleware/auth.middleware.js";
import { decideApproval } from "../../services/approvals/decisionService.js";
import { removePolicy, savePolicy } from "../../services/approvals/policyService.js";
import { countTriage } from "../../services/mail/replyService.js";
import type { ApprovalDecision, ApprovalPolicyInput } from "../../types/approvals.js";

export const handleListApprovals = async (request: Request, response: Response) => {
  const user = getAuthUser(request);
  const items =
    request.query.view === "requested"
      ? await listRequestedTasks(user.sub)
      : request.query.view === "decided"
        ? await listDecidedTasks(user.sub)
        : await listDecidableTasks(user);
  response.json({ items });
};

/** Numbers shown next to the menu entries. */
export const handleWorkCounts = async (request: Request, response: Response) => {
  const user = getAuthUser(request);
  const [approvals, replies] = await Promise.all([countDecidableTasks(user), countTriage(user)]);
  response.json({ approvals, replies });
};

export const handleDecideApproval = async (request: Request, response: Response) => {
  const input = request.body as { decision: ApprovalDecision; reason: string };
  response.json(await decideApproval(Number(request.params.id), input, getAuthUser(request)));
};

export const handleListPolicies = async (_request: Request, response: Response) => {
  response.json({ items: await listActivePolicies() });
};

export const handleSavePolicy = async (request: Request, response: Response) => {
  const items = await savePolicy(request.body as ApprovalPolicyInput, getAuthUser(request));
  response.json({ items });
};

export const handleRemovePolicy = async (request: Request, response: Response) => {
  const items = await removePolicy(String(request.params.policyKey), getAuthUser(request));
  response.json({ items });
};
