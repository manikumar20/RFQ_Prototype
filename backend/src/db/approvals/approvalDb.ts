import { getPool } from "../_shared/index.js";
import type {
  ApprovalDecision,
  ApprovalPayload,
  ApprovalPolicy,
  ApprovalPolicyInput,
  ApprovalScope,
  ApprovalStatus,
  ApprovalTask,
} from "../../types/approvals.js";
import type { AuthUser, UserRole } from "../../types/auth.js";

type PolicyRow = {
  id: number;
  policy_key: string;
  version: number;
  scope: ApprovalScope;
  category: string;
  min_value: string | null;
  max_value: string | null;
  currency: string;
  approver_role: UserRole | null;
  approver_user_id: number | null;
  approver_user_name: string | null;
  is_placeholder: boolean;
};

const amount = (value: string | null) => (value === null ? null : Number(value));

const mapPolicy = (row: PolicyRow): ApprovalPolicy => ({
  id: row.id,
  policyKey: row.policy_key,
  version: row.version,
  scope: row.scope,
  category: row.category,
  minValue: amount(row.min_value),
  maxValue: amount(row.max_value),
  currency: row.currency,
  approverRole: row.approver_role,
  approverUserId: row.approver_user_id,
  approverUserName: row.approver_user_name ?? "",
  isPlaceholder: row.is_placeholder,
});

export const listActivePolicies = async (
  scope?: ApprovalScope,
): Promise<ApprovalPolicy[]> => {
  const { rows } = await getPool().query<PolicyRow>(
    `SELECT p.*, u.name AS approver_user_name
     FROM approval_policies p LEFT JOIN auth_users u ON u.id = p.approver_user_id
     WHERE p.is_active AND ($1::text IS NULL OR p.scope = $1)
     ORDER BY p.scope, p.category, p.min_value NULLS FIRST, p.id`,
    [scope ?? null],
  );
  return rows.map(mapPolicy);
};

/** Retires a rule's current version; returns it, or undefined when there is none. */
export const retirePolicy = async (policyKey: string) => {
  const { rows } = await getPool().query<{ version: number; scope: ApprovalScope }>(
    `UPDATE approval_policies SET is_active = FALSE
     WHERE policy_key = $1 AND is_active RETURNING version, scope`,
    [policyKey],
  );
  return rows[0];
};

export const insertPolicy = async (
  policyKey: string,
  version: number,
  input: ApprovalPolicyInput,
  userId: number,
): Promise<number> => {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO approval_policies
       (policy_key, version, scope, category, min_value, max_value, currency,
        approver_role, approver_user_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [
      policyKey,
      version,
      input.scope,
      input.category,
      input.minValue,
      input.maxValue,
      input.currency,
      input.approverRole,
      input.approverUserId,
      userId,
    ],
  );
  return rows[0]!.id;
};

type TaskRow = {
  id: number;
  rfq_id: number;
  internal_id: string | null;
  scope: ApprovalScope;
  subject: string;
  title: string;
  payload: ApprovalPayload;
  payload_hash: string;
  policy_id: number;
  policy_version: number;
  approver_role: UserRole | null;
  approver_user_id: number | null;
  approver_user_name: string | null;
  requested_by: number;
  requested_by_name: string | null;
  preparer_ids: number[];
  due_at: Date;
  status: ApprovalStatus;
  decided_by_name: string | null;
  decided_at: Date | null;
  reason: string;
  created_at: Date;
};

const mapTask = (row: TaskRow): ApprovalTask => ({
  id: row.id,
  rfqId: row.rfq_id,
  rfqInternalId: row.internal_id ?? "",
  scope: row.scope,
  subject: row.subject,
  title: row.title,
  payload: row.payload,
  payloadHash: row.payload_hash,
  policyId: row.policy_id,
  policyVersion: row.policy_version,
  approverRole: row.approver_role,
  approverUserId: row.approver_user_id,
  approverUserName: row.approver_user_name ?? "",
  requestedBy: row.requested_by,
  requestedByName: row.requested_by_name ?? "",
  preparerIds: row.preparer_ids,
  dueAt: row.due_at.toISOString(),
  status: row.status,
  decidedByName: row.decided_by_name ?? "",
  decidedAt: row.decided_at?.toISOString() ?? null,
  reason: row.reason,
  createdAt: row.created_at.toISOString(),
});

const TASK_SELECT = `
  SELECT t.*, q.internal_id, a.name AS approver_user_name,
    r.name AS requested_by_name, d.name AS decided_by_name
  FROM approval_tasks t
  LEFT JOIN rfqs q ON q.id = t.rfq_id
  LEFT JOIN auth_users a ON a.id = t.approver_user_id
  LEFT JOIN auth_users r ON r.id = t.requested_by
  LEFT JOIN auth_users d ON d.id = t.decided_by
`;

const tasks = async (rest: string, values: unknown[]) =>
  (await getPool().query<TaskRow>(`${TASK_SELECT} ${rest}`, values)).rows.map(mapTask);

export const insertApprovalTask = async (input: {
  rfqId: number;
  scope: ApprovalScope;
  subject: string;
  title: string;
  payload: ApprovalPayload;
  payloadHash: string;
  policy: ApprovalPolicy;
  requestedBy: number;
  preparerIds: number[];
  dueAt: Date;
}): Promise<number> => {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO approval_tasks
       (rfq_id, scope, subject, title, payload, payload_hash, policy_id,
        policy_version, approver_role, approver_user_id, requested_by, preparer_ids, due_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
    [
      input.rfqId,
      input.scope,
      input.subject,
      input.title,
      JSON.stringify(input.payload),
      input.payloadHash,
      input.policy.id,
      input.policy.version,
      input.policy.approverRole,
      input.policy.approverUserId,
      input.requestedBy,
      input.preparerIds,
      input.dueAt,
    ],
  );
  return rows[0]!.id;
};

export const findApprovalTask = async (id: number) =>
  (await tasks("WHERE t.id = $1", [id]))[0];

/** Stops two people deciding the same request at the same time. */
export const lockApprovalTask = async (id: number) => {
  await getPool().query("SELECT id FROM approval_tasks WHERE id = $1 FOR UPDATE", [id]);
  return findApprovalTask(id);
};

/** The newest request about this subject. */
export const latestApprovalTask = async (scope: ApprovalScope, subject: string) =>
  (await tasks("WHERE t.scope = $1 AND t.subject = $2 ORDER BY t.id DESC LIMIT 1", [scope, subject]))[0];

export const listRfqApprovalTasks = (rfqId: number) =>
  tasks("WHERE t.rfq_id = $1 ORDER BY t.id DESC", [rfqId]);

/** Requests this user may decide: right role or named, and not their own work. */
const DECIDABLE = `
  t.status = 'PENDING' AND NOT ($1::int = ANY(t.preparer_ids))
  AND (t.approver_user_id = $1 OR (t.approver_user_id IS NULL AND t.approver_role >= $2::int))
`;

export const listDecidableTasks = (user: AuthUser) =>
  tasks(`WHERE ${DECIDABLE} ORDER BY t.due_at, t.id`, [user.sub, user.role]);

export const countDecidableTasks = async (user: AuthUser): Promise<number> => {
  const { rows } = await getPool().query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM approval_tasks t WHERE ${DECIDABLE}`,
    [user.sub, user.role],
  );
  return rows[0]?.total ?? 0;
};

const HISTORY_LIMIT = 200;

export const listRequestedTasks = (userId: number) =>
  tasks(`WHERE t.requested_by = $1 ORDER BY t.id DESC LIMIT ${HISTORY_LIMIT}`, [userId]);

export const listDecidedTasks = (userId: number) =>
  tasks(`WHERE t.decided_by = $1 ORDER BY t.decided_at DESC LIMIT ${HISTORY_LIMIT}`, [userId]);

export const saveDecision = async (
  task: ApprovalTask,
  decision: ApprovalDecision,
  reason: string,
  user: { id: number; email: string },
): Promise<void> => {
  await getPool().query(
    `INSERT INTO approval_decisions
       (task_id, decision, reason, decided_by, decided_by_email, payload_hash, policy_id, policy_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [task.id, decision, reason, user.id, user.email, task.payloadHash, task.policyId, task.policyVersion],
  );
  await getPool().query(
    `UPDATE approval_tasks
     SET status = $2, reason = $3, decided_by = $4, decided_at = NOW()
     WHERE id = $1`,
    [task.id, decision, reason, user.id],
  );
};

/** Cancels an open or approved request; false when it was neither. */
export const markTaskCancelled = async (id: number, reason: string): Promise<boolean> => {
  const { rowCount } = await getPool().query(
    `UPDATE approval_tasks SET status = 'CANCELLED', reason = $2
     WHERE id = $1 AND status IN ('PENDING', 'APPROVED')`,
    [id, reason],
  );
  return Boolean(rowCount);
};
