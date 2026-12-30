import { getPool } from "../_shared/index.js";
import type { SupplierApprovalStatus } from "../../types/masters.js";
import type {
  EligibilityReason,
  EligibilityResult,
  ScoreComponents,
  SupplierEligibility,
} from "../../types/sourcing.js";

export type SupplierFacts = {
  id: number;
  name: string;
  isActive: boolean;
  approvalStatus: SupplierApprovalStatus;
  country: string;
  region: string;
  certificates: { type: string; expiryDate: string | null }[];
  restrictions: { type: "CATEGORY" | "REGION"; value: string; reason: string }[];
  /** Enquiries sent on other RFQs, and how many of them got a reply. */
  enquiriesSent: number;
  enquiriesAnswered: number;
};

export const loadSupplierFacts = async (
  supplierIds: number[],
  rfqId: number,
): Promise<Map<number, SupplierFacts>> => {
  const { rows } = await getPool().query<{
    id: number;
    name: string;
    status: string;
    approval_status: SupplierApprovalStatus;
    country: string;
    region: string;
    certificates: SupplierFacts["certificates"];
    restrictions: SupplierFacts["restrictions"];
    sent: number;
    answered: number;
  }>(
    `
      SELECT s.id, s.name, s.status, s.approval_status, s.country, s.region,
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'type', c.certificate_type, 'expiryDate', c.expiry_date::text) ORDER BY c.id)
          FROM supplier_certificates c WHERE c.supplier_id = s.id
        ), '[]'::jsonb) AS certificates,
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'type', x.restriction_type, 'value', x.value, 'reason', x.reason) ORDER BY x.restriction_type, x.value)
          FROM supplier_restrictions x WHERE x.supplier_id = s.id
        ), '[]'::jsonb) AS restrictions,
        history.sent, history.answered
      FROM suppliers s
      CROSS JOIN LATERAL (
        SELECT COUNT(*)::int AS sent,
          COUNT(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM rfq_supplier_enquiry_replies r WHERE r.enquiry_id = e.id
          ))::int AS answered
        FROM rfq_supplier_enquiries e
        WHERE e.supplier_id = s.id AND e.status = 'SENT' AND e.rfq_id <> $2
      ) history
      WHERE s.id = ANY($1::int[])
    `,
    [supplierIds, rfqId],
  );
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        name: row.name,
        isActive: row.status === "ACTIVE",
        approvalStatus: row.approval_status,
        country: row.country,
        region: row.region,
        certificates: row.certificates,
        restrictions: row.restrictions,
        enquiriesSent: row.sent,
        enquiriesAnswered: row.answered,
      },
    ]),
  );
};

export const listProductCategories = async (
  productIds: number[],
): Promise<Map<number, string>> => {
  const { rows } = await getPool().query<{ id: number; category: string }>(
    "SELECT id, category FROM products WHERE id = ANY($1::int[])",
    [productIds],
  );
  return new Map(rows.map((row) => [row.id, row.category]));
};

/** Replaces the RFQ's results, so removed suppliers do not linger. */
export const saveEligibility = async (
  rfqId: number,
  results: Omit<SupplierEligibility, "checkedAt">[],
): Promise<void> => {
  await getPool().query(
    `DELETE FROM supplier_eligibility_results WHERE rfq_id = $1`,
    [rfqId],
  );
  if (!results.length) return;
  await getPool().query(
    `INSERT INTO supplier_eligibility_results
       (rfq_id, line_id, supplier_id, result, reasons, score, score_components)
     SELECT $1, x."lineItemId", x."supplierId", x.result, x.reasons, x.score, x.components
     FROM jsonb_to_recordset($2::jsonb) AS x(
       "lineItemId" int, "supplierId" int, result text, reasons jsonb,
       score numeric, components jsonb)`,
    [rfqId, JSON.stringify(results)],
  );
};

export const listEligibility = async (rfqId: number): Promise<SupplierEligibility[]> => {
  const { rows } = await getPool().query<{
    line_id: number;
    supplier_id: number;
    result: EligibilityResult;
    reasons: EligibilityReason[];
    score: string | null;
    score_components: ScoreComponents;
    checked_at: Date;
  }>(
    `SELECT * FROM supplier_eligibility_results WHERE rfq_id = $1
     ORDER BY line_id, score DESC NULLS LAST, supplier_id`,
    [rfqId],
  );
  return rows.map((row) => ({
    lineItemId: row.line_id,
    supplierId: row.supplier_id,
    result: row.result,
    reasons: row.reasons,
    score: row.score === null ? null : Number(row.score),
    components: row.score_components,
    checkedAt: row.checked_at.toISOString(),
  }));
};
