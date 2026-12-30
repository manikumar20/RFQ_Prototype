import { OUTBOX } from "../../config/businessRules.js";
import { getPool } from "../_shared/index.js";
import type { OutboxAction, OutboxStatus } from "../../types/sourcing.js";

type OutboxRow = {
  id: number;
  rfq_id: number;
  enquiry_id: number;
  enquiry_version_id: number;
  approval_task_id: number;
  payload_hash: string;
  idempotency_key: string;
  status: OutboxStatus;
  attempts: number;
  max_attempts: number;
  next_attempt_at: Date;
  last_error: string;
  created_by: number;
};

const mapAction = (row: OutboxRow): OutboxAction => ({
  id: row.id,
  rfqId: row.rfq_id,
  enquiryId: row.enquiry_id,
  enquiryVersionId: row.enquiry_version_id,
  approvalTaskId: row.approval_task_id,
  payloadHash: row.payload_hash,
  idempotencyKey: row.idempotency_key,
  status: row.status,
  attempts: row.attempts,
  maxAttempts: row.max_attempts,
  nextAttemptAt: row.next_attempt_at.toISOString(),
  lastError: row.last_error,
  createdBy: row.created_by,
});

/** Undefined when this version was already queued. */
export const enqueueEnquiry = async (input: {
  rfqId: number;
  enquiryId: number;
  enquiryVersionId: number;
  approvalTaskId: number;
  payloadHash: string;
  userId: number;
}): Promise<OutboxAction | undefined> => {
  const { rows } = await getPool().query<OutboxRow>(
    `INSERT INTO outbox_actions
       (action_type, rfq_id, enquiry_id, enquiry_version_id, approval_task_id,
        payload_hash, idempotency_key, max_attempts, created_by)
     VALUES ('SEND_ENQUIRY', $1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [
      input.rfqId,
      input.enquiryId,
      input.enquiryVersionId,
      input.approvalTaskId,
      input.payloadHash,
      `enquiry-version:${input.enquiryVersionId}`,
      OUTBOX.MAX_ATTEMPTS,
      input.userId,
    ],
  );
  return rows[0] && mapAction(rows[0]);
};

export const listRfqOutbox = async (rfqId: number): Promise<OutboxAction[]> => {
  const { rows } = await getPool().query<OutboxRow>(
    "SELECT * FROM outbox_actions WHERE rfq_id = $1 ORDER BY id",
    [rfqId],
  );
  return rows.map(mapAction);
};

/**
 * Takes the next email that is due. The row is marked before anything is sent,
 * so two workers can never take the same one. A row still marked as sending
 * long after it started belongs to a run that died.
 */
export const claimNextAction = async (): Promise<OutboxAction | undefined> => {
  const { rows } = await getPool().query<OutboxRow>(
    `UPDATE outbox_actions
     SET status = 'SENDING', attempts = attempts + 1, started_at = NOW(), updated_at = NOW()
     WHERE id = (
       SELECT id FROM outbox_actions
       WHERE (next_attempt_at <= NOW() AND (
               (status = 'QUEUED' AND attempts < max_attempts)
               -- One look more than there are tries, to settle the last one.
               OR (status = 'UNKNOWN' AND attempts <= max_attempts)))
          OR (status = 'SENDING' AND started_at < NOW() - $1 * INTERVAL '1 millisecond')
       ORDER BY next_attempt_at, id
       LIMIT 1
       FOR UPDATE SKIP LOCKED
     )
     RETURNING *`,
    [OUTBOX.STUCK_AFTER_MS],
  );
  return rows[0] && mapAction(rows[0]);
};

export const finishAction = async (
  id: number,
  input: {
    status: OutboxStatus;
    error?: string;
    retryInMs?: number;
    externalId?: string;
    receipt?: unknown;
  },
): Promise<void> => {
  await getPool().query(
    `UPDATE outbox_actions
     SET status = $2, last_error = $3,
       next_attempt_at = NOW() + $4 * INTERVAL '1 millisecond',
       external_id = COALESCE($5, external_id),
       receipt = COALESCE($6::jsonb, receipt), updated_at = NOW()
     WHERE id = $1`,
    [
      id,
      input.status,
      input.error ?? "",
      input.retryInMs ?? 0,
      input.externalId ?? null,
      input.receipt === undefined ? null : JSON.stringify(input.receipt),
    ],
  );
};

/** Gives an email that ran out of tries, or was cancelled, another round. */
export const requeueAction = async (id: number, userId: number): Promise<boolean> => {
  const { rowCount } = await getPool().query(
    `UPDATE outbox_actions
     SET status = CASE WHEN attempts > 0 THEN 'UNKNOWN' ELSE 'QUEUED' END,
       max_attempts = attempts + $2, next_attempt_at = NOW(), last_error = '',
       created_by = CASE WHEN attempts > 0 THEN created_by ELSE $3 END, updated_at = NOW()
     WHERE id = $1 AND (status IN ('FAILED', 'CANCELLED')
       OR (status = 'UNKNOWN' AND attempts > max_attempts))`,
    [id, OUTBOX.MAX_ATTEMPTS, userId],
  );
  return Boolean(rowCount);
};

/**
 * Stops emails that have not gone out; returns the enquiries they were for.
 * UNKNOWN ones are left to the worker, which first finds out what happened.
 */
export const cancelQueued = async (
  where: { rfqId: number } | { enquiryId: number },
  reason: string,
): Promise<number[]> => {
  const [column, id] = "rfqId" in where ? ["rfq_id", where.rfqId] : ["enquiry_id", where.enquiryId];
  const { rows } = await getPool().query<{ enquiry_id: number }>(
    `UPDATE outbox_actions SET status = 'CANCELLED', last_error = $2, updated_at = NOW()
     WHERE ${column} = $1 AND status = 'QUEUED' RETURNING enquiry_id`,
    [id, reason],
  );
  return rows.map((row) => row.enquiry_id);
};
