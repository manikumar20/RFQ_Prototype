import {
  countManufacturerChildren,
  deleteManufacturer as deleteManufacturerRow,
  findManufacturerById,
  insertManufacturer,
  listManufacturers as listManufacturerRows,
  updateManufacturer as updateManufacturerRow,
} from "../../db/manufacturers/manufacturerDb.js";
import type { ListPagingQuery, PagedList } from "../../db/_shared/paging.js";
import type { Manufacturer, ManufacturerInput } from "../../types/masters.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { isInUseError, PG_ERROR_CODES } from "../../db/_shared/index.js";

const uniqueNameConflict = (error: unknown) => {
  if (!(error instanceof Error) || !("code" in error)) return undefined;
  const pgError = error as { code?: string };
  if (pgError.code !== PG_ERROR_CODES.UNIQUE_VIOLATION) return undefined;
  return AppError(HTTP_STATUS.CONFLICT, "Manufacturer name already exists.", {
    code: "MANUFACTURER_NOT_UNIQUE",
  });
};

/** Groups are one level deep: a parent cannot itself have a parent or be the maker. */
const checkParent = async (
  manufacturerId: number | null,
  input: ManufacturerInput,
) => {
  if (!input.parentId) return;
  if (input.parentId === manufacturerId) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "A manufacturer cannot be its own parent.",
      { code: "MANUFACTURER_PARENT_INVALID" },
    );
  }
  const parent = await findManufacturerById(input.parentId);
  if (!parent) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Parent manufacturer was not found.",
      { code: "MANUFACTURER_NOT_FOUND" },
    );
  }
  if (parent.parentId) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      `Group under ${parent.parentName ?? "its parent"} instead.`,
      { code: "MANUFACTURER_PARENT_INVALID" },
    );
  }
  if (manufacturerId && (await countManufacturerChildren(manufacturerId)) > 0) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "This manufacturer already has others grouped under it.",
      { code: "MANUFACTURER_PARENT_INVALID" },
    );
  }
};

export const listManufacturers = async (
  query: ListPagingQuery = {},
): Promise<PagedList<Manufacturer>> => listManufacturerRows(query);

export const getManufacturer = async (manufacturerId: number) => {
  const manufacturer = await findManufacturerById(manufacturerId);
  if (!manufacturer) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Manufacturer not found.", {
      code: "MANUFACTURER_NOT_FOUND",
    });
  }
  return manufacturer;
};

export const createManufacturer = async (input: ManufacturerInput) => {
  await checkParent(null, input);
  try {
    return await insertManufacturer(input);
  } catch (error) {
    const conflict = uniqueNameConflict(error);
    if (conflict) throw conflict;
    throw error;
  }
};

export const saveManufacturer = async (
  manufacturerId: number,
  input: ManufacturerInput,
) => {
  await checkParent(manufacturerId, input);
  try {
    const updated = await updateManufacturerRow(manufacturerId, input);
    if (!updated) {
      throw AppError(HTTP_STATUS.NOT_FOUND, "Manufacturer not found.", {
        code: "MANUFACTURER_NOT_FOUND",
      });
    }
    return updated;
  } catch (error) {
    const conflict = uniqueNameConflict(error);
    if (conflict) throw conflict;
    throw error;
  }
};

export const removeManufacturer = async (manufacturerId: number) => {
  try {
    const deleted = await deleteManufacturerRow(manufacturerId);
    if (!deleted) {
      throw AppError(HTTP_STATUS.NOT_FOUND, "Manufacturer not found.", {
        code: "MANUFACTURER_NOT_FOUND",
      });
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AppError") throw error;
    if (!(error instanceof Error) || !("code" in error)) throw error;
    const pgError = error as { code?: string };
    if (isInUseError(pgError.code)) {
      throw AppError(
        HTTP_STATUS.CONFLICT,
        "Cannot delete this manufacturer while products still use it.",
        { code: "MANUFACTURER_IN_USE" },
      );
    }
    throw error;
  }
};
