import { getPool } from "../_shared/index.js";
import type { AuditAction, AuditEntity } from "../../types/audit.js";

export type AuditInput = {
  /** Null when the system acted on its own. */
  actorId: number | null;
  action: AuditAction;
  entityType: AuditEntity;
  entityId: number | string;
  rfqId?: number | null;
  data?: Record<string, unknown>;
};

/**
 * Appends to the audit trail. Call it inside the withTransaction() that makes
 * the change, so neither can be saved without the other. Errors are not caught.
 */
export const recordAudit = async (input: AuditInput): Promise<void> => {
  await getPool().query(
    `
      INSERT INTO audit_events (actor_id, actor_email, action, entity_type, entity_id, rfq_id, data)
      VALUES (
        $1::int,
        COALESCE((SELECT email FROM auth_users WHERE id = $1::int), ''),
        $2, $3, $4, $5, $6::jsonb
      )
    `,
    [
      input.actorId,
      input.action,
      input.entityType,
      String(input.entityId),
      input.rfqId ?? null,
      JSON.stringify(input.data ?? {}),
    ],
  );
};
