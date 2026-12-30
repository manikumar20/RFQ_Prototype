import { getPool } from "../../db/_shared/index.js";
import type { AuthUser } from "../../types/auth.js";
import { isAdminRole } from "../auth/authConstants.js";

/** Figures for the dashboard. Users see their own RFQs, admins see all. */
export const getDashboard = async (user: AuthUser) => {
  const owner = isAdminRole(user.role) ? null : user.sub;
  const query = async <T>(text: string) => (await getPool().query(text, [owner])).rows as T[];
  const mine = "($1::int IS NULL OR r.assigned_user_id = $1::int)";
  const open = `r.status NOT IN ('COMPLETED', 'CLOSED') AND ${mine}`;
  // Taken from the approval record, not from the RFQ's status.
  const awarded = `SELECT t.rfq_id, MAX(d.decided_at) AS at
    FROM approval_tasks t JOIN approval_decisions d ON d.task_id = t.id AND d.decision = 'APPROVED'
    WHERE t.scope = 'AWARD' GROUP BY t.rfq_id`;
  const [stages, cases, [cycle], [responses], buyers, costs] = await Promise.all([
    query<{ status: string; count: number }>(
      `SELECT r.status, COUNT(*)::int AS count FROM rfqs r WHERE ${open} GROUP BY r.status`,
    ),
    query(
      `SELECT r.id, r.internal_id AS "internalId", r.customer_name AS customer, r.status,
         r.closing_date::text AS "closingDate", COALESCE(u.name, '') AS buyer,
         COALESCE(r.closing_date < CURRENT_DATE, FALSE) AS overdue
       FROM rfqs r LEFT JOIN auth_users u ON u.id = r.assigned_user_id
       WHERE ${open} ORDER BY r.closing_date NULLS LAST, r.id LIMIT 100`,
    ),
    query<{ days: number | null; count: number }>(
      `SELECT ROUND(AVG(EXTRACT(EPOCH FROM a.at - r.created_at) / 86400)::numeric, 1)::float AS days, COUNT(*)::int AS count
       FROM rfqs r JOIN (${awarded}) a ON a.rfq_id = r.id WHERE ${mine}`,
    ),
    query<{ sent: number; answered: number }>(
      `SELECT COUNT(*)::int AS sent, COUNT(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM rfq_supplier_enquiry_replies p WHERE p.enquiry_id = e.id))::int AS answered
       FROM rfq_supplier_enquiries e JOIN rfqs r ON r.id = e.rfq_id
       WHERE e.status = 'SENT' AND ${mine}`,
    ),
    query(
      `SELECT COALESCE(u.name, 'Not assigned') AS name, COUNT(*)::int AS count
       FROM rfqs r LEFT JOIN auth_users u ON u.id = r.assigned_user_id
       WHERE ${open} GROUP BY 1 ORDER BY 2 DESC, 1`,
    ),
    query(
      `SELECT r.id, r.internal_id AS "internalId", COUNT(*)::int AS calls, SUM(c.cost_usd)::float AS "costUsd"
       FROM ai_calls c JOIN rfqs r ON r.id = c.rfq_id WHERE ${mine}
       GROUP BY r.id ORDER BY SUM(c.cost_usd) DESC NULLS LAST LIMIT 10`,
    ),
  ]);
  return { stages, cases, cycle, responses, buyers, costs };
};
