import { PG_ERROR_CODES, withTransaction } from "../../db/_shared/index.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import {
  deleteCertificate,
  findCertificate,
  findSupplierIdByName,
  importCertificate,
  insertCertificate,
  listCertificates,
  listRestrictions,
  replaceRestrictions,
  setCertificateDocument,
  updateCertificate,
} from "../../db/suppliers/complianceDb.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES, type AuditAction } from "../../types/audit.js";
import type {
  CertificateImportReport,
  SupplierCertificate,
  SupplierCertificateInput,
  SupplierRestriction,
  SupplierRestrictionInput,
} from "../../types/masters.js";
import { parseCsv } from "../../utils/csv/parseCsv.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { certificateSchema } from "../../validators/masters/mastersValidators.js";
import { storedFilePath, unlinkStoredFile } from "../rfq/documentFiles.js";
import { getSupplier } from "./supplierService.js";

const auditCertificate = (
  certificate: SupplierCertificate,
  action: AuditAction,
  userId: number,
) =>
  recordAudit({
    actorId: userId,
    action,
    entityType: AUDIT_ENTITIES.CERTIFICATE,
    entityId: certificate.id,
    data: certificate,
  });

const certificateNotFound = () =>
  AppError(HTTP_STATUS.NOT_FOUND, "Certificate not found.", {
    code: "CERTIFICATE_NOT_FOUND",
  });

const requireCertificate = async (supplierId: number, certificateId: number) => {
  const certificate = await findCertificate(supplierId, certificateId);
  if (!certificate) throw certificateNotFound();
  return certificate;
};

export const getCertificates = async (supplierId: number) => {
  await getSupplier(supplierId);
  return listCertificates(supplierId);
};

/** Adds a certificate, or changes the one named by `certificateId`. */
export const saveCertificate = async (
  supplierId: number,
  certificateId: number | null,
  input: SupplierCertificateInput,
  userId: number,
): Promise<SupplierCertificate> => {
  await getSupplier(supplierId);
  try {
    return await withTransaction(async () => {
      const saved =
        certificateId === null
          ? await insertCertificate(supplierId, input)
          : await updateCertificate(supplierId, certificateId, input);
      if (!saved) throw certificateNotFound();
      await auditCertificate(saved, AUDIT_ACTIONS.CERTIFICATE_SAVED, userId);
      return saved;
    });
  } catch (error) {
    if ((error as { code?: string }).code !== PG_ERROR_CODES.UNIQUE_VIOLATION) {
      throw error;
    }
    throw AppError(
      HTTP_STATUS.CONFLICT,
      "This supplier already has a certificate with that type and number.",
      { code: "CERTIFICATE_NOT_UNIQUE" },
    );
  }
};

export const removeCertificate = async (
  supplierId: number,
  certificateId: number,
  userId: number,
): Promise<void> => {
  const { storedName, ...certificate } = await requireCertificate(
    supplierId,
    certificateId,
  );
  await withTransaction(async () => {
    await deleteCertificate(supplierId, certificateId);
    await auditCertificate(certificate, AUDIT_ACTIONS.CERTIFICATE_DELETED, userId);
  });
  if (storedName) await unlinkStoredFile(storedFilePath(storedName));
};

export const attachCertificateDocument = async (
  supplierId: number,
  certificateId: number,
  file: { originalName: string; storedName: string },
  userId: number,
): Promise<SupplierCertificate> => {
  try {
    const { storedName: replaced, ...certificate } = await requireCertificate(
      supplierId,
      certificateId,
    );
    const saved = { ...certificate, documentName: file.originalName };
    await withTransaction(async () => {
      await setCertificateDocument(
        certificateId,
        file.originalName,
        file.storedName,
      );
      await auditCertificate(saved, AUDIT_ACTIONS.CERTIFICATE_SAVED, userId);
    });
    if (replaced) await unlinkStoredFile(storedFilePath(replaced));
    return saved;
  } catch (error) {
    await unlinkStoredFile(storedFilePath(file.storedName));
    throw error;
  }
};

export const getCertificateDocument = async (
  supplierId: number,
  certificateId: number,
) => {
  const { storedName, documentName } = await requireCertificate(
    supplierId,
    certificateId,
  );
  if (!storedName) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "This certificate has no document.", {
      code: "DOCUMENT_NOT_FOUND",
    });
  }
  return { storedName, documentName };
};

export const getRestrictions = async (supplierId: number) => {
  await getSupplier(supplierId);
  return listRestrictions(supplierId);
};

export const saveRestrictions = async (
  supplierId: number,
  restrictions: SupplierRestrictionInput[],
  userId: number,
): Promise<SupplierRestriction[]> => {
  await getSupplier(supplierId);
  await withTransaction(async () => {
    await replaceRestrictions(supplierId, restrictions);
    await recordAudit({
      actorId: userId,
      action: AUDIT_ACTIONS.SUPPLIER_RESTRICTIONS_UPDATED,
      entityType: AUDIT_ENTITIES.SUPPLIER,
      entityId: supplierId,
      data: { restrictions },
    });
  });
  return listRestrictions(supplierId);
};

const IMPORT_COLUMNS = {
  supplier_name: "supplier",
  certificate_type: "type",
  certificate_number: "number",
  issuer: "issuer",
  valid_from: "validFrom",
  expiry_date: "expiryDate",
} as const;
const REQUIRED_COLUMNS = ["supplier_name", "certificate_type"];

const badCsv = (message: string) =>
  AppError(HTTP_STATUS.BAD_REQUEST, message, { code: "CSV_INVALID" });

const readCsv = (csv: string) => {
  try {
    return parseCsv(csv);
  } catch (error) {
    throw badCsv((error as Error).message);
  }
};

/** Saves every valid row and reports the others with their line number. */
export const importCertificates = async (
  csv: string,
  userId: number,
): Promise<CertificateImportReport> => {
  const [header, ...rows] = readCsv(csv);
  const columns = (header?.cells ?? []).map((name) =>
    name.toLowerCase().replace(/\s+/g, "_"),
  );
  const unknown = columns.filter((name) => !(name in IMPORT_COLUMNS));
  const missing = REQUIRED_COLUMNS.filter((name) => !columns.includes(name));
  if (unknown.length || missing.length || new Set(columns).size !== columns.length) {
    throw badCsv(
      `The first line must name these columns: ${Object.keys(IMPORT_COLUMNS).join(", ")}.`,
    );
  }
  if (!rows.length) throw badCsv("The file has no certificate rows.");

  const report: CertificateImportReport = { created: 0, updated: 0, errors: [] };
  await withTransaction(async () => {
    for (const { line, cells } of rows) {
      const fail = (message: string) => report.errors.push({ line, message });
      if (cells.length > columns.length) {
        fail("The row has more cells than the first line.");
        continue;
      }
      const { supplier = "", ...values } = Object.fromEntries(
        columns.map((name, index) => [
          IMPORT_COLUMNS[name as keyof typeof IMPORT_COLUMNS],
          cells[index] ?? "",
        ]),
      ) as Record<string, string>;
      const parsed = certificateSchema.safeParse(values);
      if (!parsed.success) {
        fail(parsed.error.issues.map((issue) => issue.message).join(" "));
        continue;
      }
      const supplierId = supplier ? await findSupplierIdByName(supplier) : null;
      if (!supplierId) {
        fail(
          supplier
            ? `Supplier "${supplier}" was not found, or the name is not unique.`
            : "Supplier name is required.",
        );
        continue;
      }
      try {
        const { certificate, created } = await withTransaction(() =>
          importCertificate(supplierId, parsed.data),
        );
        await auditCertificate(
          certificate,
          AUDIT_ACTIONS.CERTIFICATES_IMPORTED,
          userId,
        );
        if (created) report.created += 1;
        else report.updated += 1;
      } catch (error) {
        // A new date can contradict the stored one.
        if ((error as { code?: string }).code !== PG_ERROR_CODES.CHECK_VIOLATION) {
          throw error;
        }
        fail("Expiry date is before the valid-from date already stored.");
      }
    }
  });
  return report;
};
