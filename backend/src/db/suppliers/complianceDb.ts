import { getPool, withTransaction } from "../_shared/index.js";
import type {
  SupplierCertificate,
  SupplierCertificateInput,
  SupplierRestriction,
  SupplierRestrictionInput,
} from "../../types/masters.js";

const pool = getPool();

type CertificateRow = {
  id: string | number;
  supplier_id: string | number;
  certificate_type: string;
  certificate_number: string;
  issuer: string;
  valid_from: string | null;
  expiry_date: string | null;
  document_name: string;
};

const CERTIFICATE_COLUMNS = `
  id, supplier_id, certificate_type, certificate_number, issuer,
  valid_from::text AS valid_from, expiry_date::text AS expiry_date, document_name
`;

const mapCertificate = (row: CertificateRow): SupplierCertificate => ({
  id: Number(row.id),
  supplierId: Number(row.supplier_id),
  type: row.certificate_type,
  number: row.certificate_number,
  issuer: row.issuer,
  validFrom: row.valid_from,
  expiryDate: row.expiry_date,
  documentName: row.document_name,
});

const certificateValues = (input: SupplierCertificateInput) => [
  input.type,
  input.number,
  input.issuer,
  input.validFrom,
  input.expiryDate,
];

export const listCertificates = async (
  supplierId: number,
): Promise<SupplierCertificate[]> => {
  const { rows } = await pool.query<CertificateRow>(
    `SELECT ${CERTIFICATE_COLUMNS} FROM supplier_certificates
     WHERE supplier_id = $1
     ORDER BY UPPER(certificate_type), expiry_date NULLS LAST, id`,
    [supplierId],
  );
  return rows.map(mapCertificate);
};

export const findCertificate = async (
  supplierId: number,
  certificateId: number,
): Promise<(SupplierCertificate & { storedName: string }) | undefined> => {
  const { rows } = await pool.query<
    CertificateRow & { document_stored_name: string }
  >(
    `SELECT ${CERTIFICATE_COLUMNS}, document_stored_name FROM supplier_certificates
     WHERE supplier_id = $1 AND id = $2`,
    [supplierId, certificateId],
  );
  const row = rows[0];
  return row && { ...mapCertificate(row), storedName: row.document_stored_name };
};

export const insertCertificate = async (
  supplierId: number,
  input: SupplierCertificateInput,
): Promise<SupplierCertificate> => {
  const { rows } = await pool.query<CertificateRow>(
    `INSERT INTO supplier_certificates
       (supplier_id, certificate_type, certificate_number, issuer, valid_from, expiry_date)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${CERTIFICATE_COLUMNS}`,
    [supplierId, ...certificateValues(input)],
  );
  if (!rows[0]) throw new Error("Certificate insert did not return a row.");
  return mapCertificate(rows[0]);
};

export const updateCertificate = async (
  supplierId: number,
  certificateId: number,
  input: SupplierCertificateInput,
): Promise<SupplierCertificate | undefined> => {
  const { rows } = await pool.query<CertificateRow>(
    `UPDATE supplier_certificates
     SET certificate_type = $3, certificate_number = $4, issuer = $5,
         valid_from = $6, expiry_date = $7, updated_at = NOW()
     WHERE supplier_id = $1 AND id = $2
     RETURNING ${CERTIFICATE_COLUMNS}`,
    [supplierId, certificateId, ...certificateValues(input)],
  );
  return rows[0] && mapCertificate(rows[0]);
};

/**
 * Adds an imported certificate, or updates the one with the same type and
 * number. An empty cell keeps the stored value.
 */
export const importCertificate = async (
  supplierId: number,
  input: SupplierCertificateInput,
): Promise<{ certificate: SupplierCertificate; created: boolean }> => {
  const { rows } = await pool.query<CertificateRow & { created: boolean }>(
    `INSERT INTO supplier_certificates AS c
       (supplier_id, certificate_type, certificate_number, issuer, valid_from, expiry_date)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (supplier_id, UPPER(certificate_type), UPPER(certificate_number))
     DO UPDATE SET
       issuer = COALESCE(NULLIF(EXCLUDED.issuer, ''), c.issuer),
       valid_from = COALESCE(EXCLUDED.valid_from, c.valid_from),
       expiry_date = COALESCE(EXCLUDED.expiry_date, c.expiry_date),
       updated_at = NOW()
     RETURNING ${CERTIFICATE_COLUMNS}, (xmax = 0) AS created`,
    [supplierId, ...certificateValues(input)],
  );
  const row = rows[0];
  if (!row) throw new Error("Certificate import did not return a row.");
  return { certificate: mapCertificate(row), created: row.created };
};

export const deleteCertificate = async (
  supplierId: number,
  certificateId: number,
): Promise<void> => {
  await pool.query(
    `DELETE FROM supplier_certificates WHERE supplier_id = $1 AND id = $2`,
    [supplierId, certificateId],
  );
};

export const setCertificateDocument = async (
  certificateId: number,
  fileName: string,
  storedName: string,
): Promise<void> => {
  await pool.query(
    `UPDATE supplier_certificates
     SET document_name = $2, document_stored_name = $3, updated_at = NOW()
     WHERE id = $1`,
    [certificateId, fileName, storedName],
  );
};

export const listCertificateFiles = async (
  supplierId: number,
): Promise<string[]> => {
  const { rows } = await pool.query<{ document_stored_name: string }>(
    `SELECT document_stored_name FROM supplier_certificates
     WHERE supplier_id = $1 AND document_stored_name <> ''`,
    [supplierId],
  );
  return rows.map((row) => row.document_stored_name);
};

export const findSupplierIdByName = async (
  name: string,
): Promise<number | null> => {
  const { rows } = await pool.query<{ id: string | number }>(
    `SELECT id FROM suppliers WHERE LOWER(TRIM(name)) = LOWER($1)`,
    [name.trim()],
  );
  // Two suppliers whose names differ only in case or spaces: do not pick one.
  return rows.length === 1 ? Number(rows[0]?.id) : null;
};

export const listRestrictions = async (
  supplierId: number,
): Promise<SupplierRestriction[]> => {
  const { rows } = await pool.query<{
    id: string | number;
    restriction_type: SupplierRestriction["type"];
    value: string;
    reason: string;
  }>(
    `SELECT id, restriction_type, value, reason FROM supplier_restrictions
     WHERE supplier_id = $1 ORDER BY restriction_type, UPPER(value)`,
    [supplierId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    type: row.restriction_type,
    value: row.value,
    reason: row.reason,
  }));
};

export const replaceRestrictions = (
  supplierId: number,
  restrictions: SupplierRestrictionInput[],
): Promise<void> =>
  withTransaction(async () => {
    await pool.query(`DELETE FROM supplier_restrictions WHERE supplier_id = $1`, [
      supplierId,
    ]);
    for (const { type, value, reason } of restrictions) {
      await pool.query(
        `INSERT INTO supplier_restrictions (supplier_id, restriction_type, value, reason)
         VALUES ($1, $2, $3, $4)`,
        [supplierId, type, value, reason],
      );
    }
  });
