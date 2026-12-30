import { getPool } from "../_shared/index.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../../types/audit.js";
import { RFQ_TASK_TYPES, type RfqTask } from "../../types/evidence.js";
import { recordAudit } from "../audit/auditDb.js";

type TaskRow = {
  id: number;
  line_id: number | null;
  field_key: string;
  note: string;
  created_by_name: string | null;
  created_at: Date;
};

export const listOpenTasks = async (rfqId: number): Promise<RfqTask[]> => {
  const { rows } = await getPool().query<TaskRow>(
    `
      SELECT t.id, t.line_id, t.field_key, t.note, t.created_at,
        u.name AS created_by_name
      FROM rfq_tasks t
      LEFT JOIN auth_users u ON u.id = t.created_by
      WHERE t.rfq_id = $1 AND t.status = 'OPEN'
        AND t.task_type = '${RFQ_TASK_TYPES.CLARIFICATION}'
      ORDER BY t.id
    `,
    [rfqId],
  );
  return rows.map((row) => ({
    id: row.id,
    lineItemId: row.line_id,
    fieldKey: row.field_key,
    note: row.note,
    createdByName: row.created_by_name ?? "",
    createdAt: row.created_at.toISOString(),
  }));
};

/** One open clarification per field: asking again replaces the note. */
export const openClarification = async (input: {
  rfqId: number;
  lineItemId: number | null;
  fieldKey: string;
  note: string;
  /** Null when the system opens it. */
  userId: number | null;
}): Promise<{ id: number; created: boolean }> => {
  const { rows } = await getPool().query<{ id: number; created: boolean }>(
    `
      INSERT INTO rfq_tasks (rfq_id, line_id, field_key, task_type, note, created_by)
      VALUES ($1, $2, $3, '${RFQ_TASK_TYPES.CLARIFICATION}', $4, $5)
      ON CONFLICT (rfq_id, COALESCE(line_id, 0), field_key, task_type)
        WHERE status = 'OPEN'
      DO UPDATE SET
        note = CASE WHEN $5::int IS NULL THEN rfq_tasks.note ELSE EXCLUDED.note END,
        created_by = COALESCE(EXCLUDED.created_by, rfq_tasks.created_by)
      RETURNING id, (xmax = 0) AS created
    `,
    [input.rfqId, input.lineItemId, input.fieldKey, input.note, input.userId],
  );
  const row = rows[0];
  if (!row) throw new Error("Failed to open the clarification.");
  return row;
};

/** Closes the field's clarification, if one is open. */
export const closeClarification = async (
  rfqId: number,
  lineItemId: number | null,
  fieldKey: string,
  userId: number,
): Promise<void> => {
  const { rows } = await getPool().query<{ id: number }>(
    `
      UPDATE rfq_tasks
      SET status = 'DONE', resolved_by = $4, resolved_at = NOW()
      WHERE rfq_id = $1 AND line_id IS NOT DISTINCT FROM $2 AND field_key = $3
        AND task_type = '${RFQ_TASK_TYPES.CLARIFICATION}' AND status = 'OPEN'
      RETURNING id
    `,
    [rfqId, lineItemId, fieldKey, userId],
  );
  const task = rows[0];
  if (!task) return;
  await recordAudit({
    actorId: userId,
    action: AUDIT_ACTIONS.CLARIFICATION_CLOSED,
    entityType: AUDIT_ENTITIES.TASK,
    entityId: task.id,
    rfqId,
    data: { lineItemId, fieldKey },
  });
};

export const listEscalations = async (
  rfqId: number,
): Promise<{ lineItemId: number | null; note: string }[]> => {
  const { rows } = await getPool().query<{ line_id: number | null; note: string }>(
    `SELECT line_id, note FROM rfq_tasks
     WHERE rfq_id = $1 AND status = 'OPEN'
       AND task_type = '${RFQ_TASK_TYPES.SOURCING_ESCALATION}'
     ORDER BY id`,
    [rfqId],
  );
  return rows.map((row) => ({ lineItemId: row.line_id, note: row.note }));
};

const auditEscalation = (
  action: (typeof AUDIT_ACTIONS)["SOURCING_ESCALATED" | "SOURCING_ESCALATION_CLOSED"],
  taskId: number,
  rfqId: number,
  data: Record<string, unknown>,
) =>
  recordAudit({
    actorId: null,
    action,
    entityType: AUDIT_ENTITIES.TASK,
    entityId: taskId,
    rfqId,
    data,
  });

/** No supplier may be used for this line, so a person has to act. */
export const openEscalation = async (rfqId: number, lineItemId: number, note: string) => {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO rfq_tasks (rfq_id, line_id, task_type, note)
     VALUES ($1, $2, '${RFQ_TASK_TYPES.SOURCING_ESCALATION}', $3)
     ON CONFLICT (rfq_id, COALESCE(line_id, 0), field_key, task_type)
       WHERE status = 'OPEN' DO NOTHING
     RETURNING id`,
    [rfqId, lineItemId, note],
  );
  if (rows[0]) {
    await auditEscalation(AUDIT_ACTIONS.SOURCING_ESCALATED, rows[0].id, rfqId, { lineItemId, note });
  }
};

/** The task stays the same one; only what the person has to do changed. */
export const updateEscalationNote = async (rfqId: number, lineItemId: number, note: string) => {
  await getPool().query(
    `UPDATE rfq_tasks SET note = $3
     WHERE rfq_id = $1 AND line_id = $2 AND status = 'OPEN'
       AND task_type = '${RFQ_TASK_TYPES.SOURCING_ESCALATION}'`,
    [rfqId, lineItemId, note],
  );
};

export const closeEscalation = async (rfqId: number, lineItemId: number) => {
  const { rows } = await getPool().query<{ id: number }>(
    `UPDATE rfq_tasks SET status = 'DONE', resolved_at = NOW()
     WHERE rfq_id = $1 AND line_id = $2 AND status = 'OPEN'
       AND task_type = '${RFQ_TASK_TYPES.SOURCING_ESCALATION}'
     RETURNING id`,
    [rfqId, lineItemId],
  );
  if (rows[0]) {
    await auditEscalation(AUDIT_ACTIONS.SOURCING_ESCALATION_CLOSED, rows[0].id, rfqId, { lineItemId });
  }
};
