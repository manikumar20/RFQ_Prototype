import { findManufacturerById } from "../../db/manufacturers/manufacturerDb.js";
import {
  deleteSupplier as deleteSupplierRow,
  findSupplierById,
  findSupplierCapabilities,
  replaceSupplierCapabilities,
  insertSupplier,
  listSuppliers as listSupplierRows,
  updateSupplier as updateSupplierRow,
} from "../../db/suppliers/supplierDb.js";
import type { ListPagingQuery, PagedList } from "../../db/_shared/paging.js";
import type {
  Supplier,
  SupplierCapabilities,
  SupplierCapabilitiesInput,
  SupplierInput,
} from "../../types/masters.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import {
  isInUseError,
  PG_ERROR_CODES,
  withTransaction,
} from "../../db/_shared/index.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import { listCertificateFiles } from "../../db/suppliers/complianceDb.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES, type AuditAction } from "../../types/audit.js";
import { storedFilePath, unlinkStoredFile } from "../rfq/documentFiles.js";

const auditSupplier = (
  supplierId: number,
  action: AuditAction,
  userId: number,
  data: Record<string, unknown>,
) =>
  recordAudit({
    actorId: userId,
    action,
    entityType: AUDIT_ENTITIES.SUPPLIER,
    entityId: supplierId,
    data,
  });

const uniqueNameConflict = (error: unknown) => {
  if (!(error instanceof Error) || !("code" in error)) return undefined;
  const pgError = error as { code?: string };
  if (pgError.code !== PG_ERROR_CODES.UNIQUE_VIOLATION) return undefined;
  return AppError(HTTP_STATUS.CONFLICT, "Supplier name already exists.", {
    code: "SUPPLIER_NOT_UNIQUE",
  });
};

const normalizeInput = async (input: SupplierInput): Promise<SupplierInput> => {
  if (!input.isManufacturer) {
    return { ...input, manufacturerId: null };
  }
  if (!input.manufacturerId) {
    return { ...input, manufacturerId: null };
  }
  const manufacturer = await findManufacturerById(input.manufacturerId);
  if (!manufacturer) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Linked manufacturer was not found.",
      { code: "MANUFACTURER_NOT_FOUND" },
    );
  }
  return input;
};

export const listSuppliers = async (
  query: ListPagingQuery = {},
): Promise<PagedList<Supplier>> => listSupplierRows(query);

export const getSupplier = async (supplierId: number) => {
  const supplier = await findSupplierById(supplierId);
  if (!supplier) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Supplier not found.", {
      code: "SUPPLIER_NOT_FOUND",
    });
  }
  return supplier;
};

export const createSupplier = async (input: SupplierInput, userId: number) => {
  const normalized = await normalizeInput(input);
  try {
    return await withTransaction(async () => {
      const supplier = await insertSupplier(normalized);
      await auditSupplier(supplier.id, AUDIT_ACTIONS.SUPPLIER_CREATED, userId, {
        after: supplier,
      });
      return supplier;
    });
  } catch (error) {
    const conflict = uniqueNameConflict(error);
    if (conflict) throw conflict;
    throw error;
  }
};

export const saveSupplier = async (
  supplierId: number,
  input: SupplierInput,
  userId: number,
) => {
  const normalized = await normalizeInput(input);
  try {
    return await withTransaction(async () => {
      const before = await getSupplier(supplierId);
      const updated = await updateSupplierRow(supplierId, normalized);
      if (!updated) {
        throw AppError(HTTP_STATUS.NOT_FOUND, "Supplier not found.", {
          code: "SUPPLIER_NOT_FOUND",
        });
      }
      await auditSupplier(supplierId, AUDIT_ACTIONS.SUPPLIER_UPDATED, userId, {
        before,
        after: updated,
      });
      return updated;
    });
  } catch (error) {
    const conflict = uniqueNameConflict(error);
    if (conflict) throw conflict;
    throw error;
  }
};

export const removeSupplier = async (supplierId: number, userId: number) => {
  try {
    const files = await listCertificateFiles(supplierId);
    await withTransaction(async () => {
      const before = await getSupplier(supplierId);
      await deleteSupplierRow(supplierId);
      await auditSupplier(supplierId, AUDIT_ACTIONS.SUPPLIER_DELETED, userId, {
        before,
      });
    });
    await Promise.all(files.map((name) => unlinkStoredFile(storedFilePath(name))));
  } catch (error) {
    if (error instanceof Error && error.name === "AppError") throw error;
    if (!(error instanceof Error) || !("code" in error)) throw error;
    const pgError = error as { code?: string };
    if (isInUseError(pgError.code)) {
      throw AppError(
        HTTP_STATUS.CONFLICT,
        "Cannot delete this supplier while products still use it.",
        { code: "SUPPLIER_IN_USE" },
      );
    }
    throw error;
  }
};

export const getSupplierCapabilities = async (
  supplierId: number,
): Promise<SupplierCapabilities> => {
  await getSupplier(supplierId);
  return findSupplierCapabilities(supplierId);
};

/** Replace the makers (with spares flag) and categories a supplier covers. */
export const saveSupplierCapabilities = async (
  supplierId: number,
  input: SupplierCapabilitiesInput,
  userId: number,
): Promise<SupplierCapabilities> => {
  await getSupplier(supplierId);
  for (const maker of input.manufacturers) {
    if (!(await findManufacturerById(maker.manufacturerId))) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        "A selected manufacturer was not found.",
        { code: "MANUFACTURER_NOT_FOUND" },
      );
    }
  }
  await withTransaction(async () => {
    await replaceSupplierCapabilities(supplierId, input);
    await auditSupplier(
      supplierId,
      AUDIT_ACTIONS.SUPPLIER_CAPABILITIES_UPDATED,
      userId,
      input,
    );
  });
  return findSupplierCapabilities(supplierId);
};
