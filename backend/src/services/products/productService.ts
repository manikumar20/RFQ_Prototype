import { findManufacturerById } from "../../db/manufacturers/manufacturerDb.js";
import {
  deleteProduct as deleteProductRow,
  findProductById,
  insertProduct,
  listProducts as listProductRows,
  updateProduct as updateProductRow,
} from "../../db/products/productDb.js";
import { findSupplierById } from "../../db/suppliers/supplierDb.js";
import type { ListPagingQuery, PagedList } from "../../db/_shared/paging.js";
import type {
  Product,
  ProductInput,
  ProductManufacturerInput,
} from "../../types/masters.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { PG_ERROR_CODES } from "../../db/_shared/index.js";

const uniquePartConflict = (error: unknown) => {
  if (!(error instanceof Error) || !("code" in error)) return undefined;
  const pgError = error as { code?: string; constraint?: string };
  if (pgError.code !== PG_ERROR_CODES.UNIQUE_VIOLATION) return undefined;
  const constraint = (pgError.constraint ?? "").toLowerCase();
  if (constraint.includes("product_maker")) {
    return AppError(
      HTTP_STATUS.CONFLICT,
      "This manufacturer is already linked to the product.",
      {
        code: "PRODUCT_MANUFACTURER_NOT_UNIQUE",
      },
    );
  }
  return AppError(
    HTTP_STATUS.CONFLICT,
    "Part number already exists for this manufacturer.",
    { code: "PRODUCT_NOT_UNIQUE" },
  );
};

const normalizeProductInput = async (
  input: ProductInput,
): Promise<ProductInput> => {
  const manufacturers: ProductManufacturerInput[] = [];
  const seenMakers = new Set<number>();

  input.manufacturers.forEach((link) => {
    const manufacturerId = Number(link.manufacturerId);
    const partNumber = link.partNumber.trim();
    if (!Number.isInteger(manufacturerId) || manufacturerId < 1) return;
    if (!partNumber) return;
    if (seenMakers.has(manufacturerId)) return;
    seenMakers.add(manufacturerId);
    manufacturers.push({
      manufacturerId,
      partNumber,
    });
  });

  if (manufacturers.length === 0) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Add at least one manufacturer with a part number.",
      { code: "PRODUCT_MANUFACTURER_REQUIRED" },
    );
  }

  for (const link of manufacturers) {
    const manufacturer = await findManufacturerById(link.manufacturerId);
    if (!manufacturer) {
      throw AppError(HTTP_STATUS.BAD_REQUEST, "Manufacturer was not found.", {
        code: "MANUFACTURER_REQUIRED",
      });
    }
  }

  const supplierIds: number[] = [];
  const seenSuppliers = new Set<number>();
  for (const rawId of input.supplierIds) {
    const supplierId = Number(rawId);
    if (!Number.isInteger(supplierId) || supplierId < 1) continue;
    if (seenSuppliers.has(supplierId)) continue;
    seenSuppliers.add(supplierId);
    const supplier = await findSupplierById(supplierId);
    if (!supplier) {
      throw AppError(HTTP_STATUS.BAD_REQUEST, "Supplier was not found.", {
        code: "SUPPLIER_NOT_FOUND",
      });
    }
    supplierIds.push(supplierId);
  }

  return {
    partDescription: input.partDescription,
    category: input.category,
    model: input.model,
    technicalSpecification: input.technicalSpecification,
    status: input.status,
    manufacturers,
    supplierIds,
  };
};

export const listProducts = async (
  query: ListPagingQuery = {},
): Promise<PagedList<Product>> => listProductRows(query);

export const getProduct = async (productId: number) => {
  const product = await findProductById(productId);
  if (!product) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Product not found.", {
      code: "PRODUCT_NOT_FOUND",
    });
  }
  return product;
};

export const createProduct = async (input: ProductInput) => {
  const normalized = await normalizeProductInput(input);
  try {
    return await insertProduct(normalized);
  } catch (error) {
    const conflict = uniquePartConflict(error);
    if (conflict) throw conflict;
    throw error;
  }
};

export const saveProduct = async (productId: number, input: ProductInput) => {
  const normalized = await normalizeProductInput(input);
  try {
    const updated = await updateProductRow(productId, normalized);
    if (!updated) {
      throw AppError(HTTP_STATUS.NOT_FOUND, "Product not found.", {
        code: "PRODUCT_NOT_FOUND",
      });
    }
    return updated;
  } catch (error) {
    const conflict = uniquePartConflict(error);
    if (conflict) throw conflict;
    throw error;
  }
};

export const removeProduct = async (productId: number) => {
  const deleted = await deleteProductRow(productId);
  if (!deleted) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Product not found.", {
      code: "PRODUCT_NOT_FOUND",
    });
  }
};
