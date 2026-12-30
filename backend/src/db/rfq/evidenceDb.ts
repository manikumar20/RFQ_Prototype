import { getPool } from "../_shared/index.js";
import {
  EVIDENCE_ORIGINS,
  EVIDENCE_STATUSES,
  type EvidenceOrigin,
  type EvidenceStatus,
  type FieldEvidence,
  type FieldSource,
  type SourceCheck,
} from "../../types/evidence.js";

type EvidenceRow = {
  id: number;
  line_id: number | null;
  field_key: string;
  value: string | null;
  unit: string | null;
  extracted_value: string | null;
  origin: EvidenceOrigin;
  document_id: number | null;
  document_name: string | null;
  document_version: number | null;
  page: number | null;
  location: string;
  span: string | null;
  source_check: SourceCheck;
  confidence: string | null;
  status: EvidenceStatus;
  verified_by_name: string | null;
  verified_at: Date | null;
  corrected_by_name: string | null;
  corrected_at: Date | null;
};

const mapEvidence = (row: EvidenceRow): FieldEvidence => ({
  id: row.id,
  lineItemId: row.line_id,
  key: row.field_key,
  value: row.value,
  unit: row.unit,
  extractedValue: row.extracted_value,
  origin: row.origin,
  documentId: row.document_id,
  documentName: row.document_name ?? "",
  documentVersion: row.document_version,
  page: row.page,
  location: row.location,
  span: row.span,
  sourceCheck: row.source_check,
  confidence: row.confidence === null ? null : Number(row.confidence),
  status: row.status,
  verifiedByName: row.verified_by_name ?? "",
  verifiedAt: row.verified_at?.toISOString() ?? null,
  correctedByName: row.corrected_by_name ?? "",
  correctedAt: row.corrected_at?.toISOString() ?? null,
});

const CONFLICT = "(rfq_id, COALESCE(line_id, 0), field_key)";

export const listFieldEvidence = async (
  rfqId: number,
  lineItemIds?: number[],
): Promise<FieldEvidence[]> => {
  const { rows } = await getPool().query<EvidenceRow>(
    `
      SELECT e.*, d.file_name AS document_name,
        v.name AS verified_by_name, c.name AS corrected_by_name
      FROM rfq_field_evidence e
      LEFT JOIN rfq_documents d ON d.id = e.document_id
      LEFT JOIN auth_users v ON v.id = e.verified_by
      LEFT JOIN auth_users c ON c.id = e.corrected_by
      WHERE e.rfq_id = $1 AND ($2::int[] IS NULL OR e.line_id = ANY($2))
      ORDER BY e.id
    `,
    [rfqId, lineItemIds ?? null],
  );
  return rows.map(mapEvidence);
};

export type ReadField = FieldSource & {
  value: string;
  unit?: string | null;
  documentId: number | null;
  documentVersion: number | null;
};

/** Saves what a reader found. Fields a user already reviewed are left alone. */
export const saveReadEvidence = async (
  rfqId: number,
  lineItemId: number | null,
  fields: ReadField[],
): Promise<void> => {
  for (const field of fields) {
    await getPool().query(
      `
        INSERT INTO rfq_field_evidence (
          rfq_id, line_id, field_key, value, unit, extracted_value, origin,
          document_id, document_version, page, location, span, source_check, confidence
        )
        VALUES ($1, $2, $3, $4, $5, $4, $6, $7, $8, $9, $10, $11, $12, $13)
        ON CONFLICT ${CONFLICT} DO UPDATE SET
          value = EXCLUDED.value,
          unit = EXCLUDED.unit,
          extracted_value = EXCLUDED.extracted_value,
          origin = EXCLUDED.origin,
          document_id = EXCLUDED.document_id,
          document_version = EXCLUDED.document_version,
          page = EXCLUDED.page,
          location = EXCLUDED.location,
          span = EXCLUDED.span,
          source_check = EXCLUDED.source_check,
          confidence = EXCLUDED.confidence,
          updated_at = NOW()
        WHERE rfq_field_evidence.status = '${EVIDENCE_STATUSES.UNVERIFIED}'
      `,
      [
        rfqId,
        lineItemId,
        field.key,
        field.value,
        field.unit ?? null,
        field.origin,
        field.documentId,
        field.documentVersion,
        field.page,
        field.location,
        field.span,
        field.sourceCheck,
        field.confidence,
      ],
    );
  }
};

/**
 * A user confirmed the value. `origin` is used only when no evidence exists:
 * MANUAL for a value the user typed, UNKNOWN for one stored before evidence.
 */
export const markFieldVerified = async (input: {
  rfqId: number;
  lineItemId: number | null;
  key: string;
  value: string;
  unit?: string | null;
  userId: number;
  origin: EvidenceOrigin;
}): Promise<void> => {
  await getPool().query(
    `
      INSERT INTO rfq_field_evidence (
        rfq_id, line_id, field_key, value, unit, origin, status, verified_by, verified_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, '${EVIDENCE_STATUSES.VERIFIED}', $7, NOW())
      ON CONFLICT ${CONFLICT} DO UPDATE SET
        value = EXCLUDED.value,
        unit = EXCLUDED.unit,
        status = CASE
          WHEN rfq_field_evidence.corrected_at IS NULL THEN '${EVIDENCE_STATUSES.VERIFIED}'
          ELSE '${EVIDENCE_STATUSES.CORRECTED}'
        END,
        verified_by = EXCLUDED.verified_by,
        verified_at = NOW(),
        updated_at = NOW()
    `,
    [
      input.rfqId,
      input.lineItemId,
      input.key,
      input.value,
      input.unit ?? null,
      input.origin,
      input.userId,
    ],
  );
};

/** A user replaced the value; what was read from the document is kept. */
export const markFieldCorrected = async (input: {
  rfqId: number;
  lineItemId: number | null;
  key: string;
  /** Null when the user emptied the field. */
  value: string | null;
  unit?: string | null;
  userId: number;
}): Promise<void> => {
  await getPool().query(
    `
      INSERT INTO rfq_field_evidence (
        rfq_id, line_id, field_key, value, unit, origin, status, corrected_by, corrected_at
      )
      VALUES ($1, $2, $3, $4, $5, '${EVIDENCE_ORIGINS.MANUAL}', '${EVIDENCE_STATUSES.CORRECTED}', $6, NOW())
      ON CONFLICT ${CONFLICT} DO UPDATE SET
        value = EXCLUDED.value,
        unit = EXCLUDED.unit,
        status = EXCLUDED.status,
        corrected_by = EXCLUDED.corrected_by,
        corrected_at = NOW(),
        updated_at = NOW()
    `,
    [
      input.rfqId,
      input.lineItemId,
      input.key,
      input.value,
      input.unit ?? null,
      input.userId,
    ],
  );
};

/** The value is in doubt again, so it has to be verified again. */
export const reopenField = async (
  rfqId: number,
  lineItemId: number | null,
  key: string,
): Promise<void> => {
  await getPool().query(
    `
      UPDATE rfq_field_evidence
      SET status = '${EVIDENCE_STATUSES.UNVERIFIED}', updated_at = NOW()
      WHERE rfq_id = $1 AND line_id IS NOT DISTINCT FROM $2 AND field_key = $3
    `,
    [rfqId, lineItemId, key],
  );
};

/** Copies a line's evidence, review status included, to a line split from it. */
export const copyLineEvidence = async (
  fromLineItemId: number,
  toLineItemId: number,
): Promise<void> => {
  await getPool().query(
    `
      INSERT INTO rfq_field_evidence (
        rfq_id, line_id, field_key, value, unit, extracted_value, origin,
        document_id, document_version, page, location, span, source_check,
        confidence, status, verified_by, verified_at, corrected_by, corrected_at
      )
      SELECT rfq_id, $2, field_key, value, unit, extracted_value, origin,
        document_id, document_version, page, location, span, source_check,
        confidence, status, verified_by, verified_at, corrected_by, corrected_at
      FROM rfq_field_evidence
      WHERE line_id = $1
      ON CONFLICT ${CONFLICT} DO NOTHING
    `,
    [fromLineItemId, toLineItemId],
  );
};

/** Current value after the app derived it (e.g. item number 10 split into 10.1). */
export const setEvidenceValue = async (
  lineItemId: number,
  key: string,
  value: string,
): Promise<void> => {
  await getPool().query(
    `UPDATE rfq_field_evidence SET value = $3, updated_at = NOW() WHERE line_id = $1 AND field_key = $2`,
    [lineItemId, key, value],
  );
};

export const setQuantityUnit = async (
  lineItemId: number,
  unit: string | null,
): Promise<void> => {
  await getPool().query(
    `UPDATE rfq_field_evidence SET unit = $2, updated_at = NOW() WHERE line_id = $1 AND field_key = 'quantity'`,
    [lineItemId, unit],
  );
};

/** An approver accepted that the field stays empty. */
export const markFieldException = async (
  rfqId: number,
  lineItemId: number,
  key: string,
): Promise<void> => {
  await getPool().query(
    `
      INSERT INTO rfq_field_evidence (rfq_id, line_id, field_key, value, origin, status)
      VALUES ($1, $2, $3, NULL, '${EVIDENCE_ORIGINS.MANUAL}', '${EVIDENCE_STATUSES.EXCEPTION}')
      ON CONFLICT ${CONFLICT} DO UPDATE SET
        value = NULL, status = EXCLUDED.status, updated_at = NOW()
    `,
    [rfqId, lineItemId, key],
  );
};
