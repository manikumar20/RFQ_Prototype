import type { Request, Response } from "express";
import {
  createSupplier,
  getSupplier,
  getSupplierCapabilities,
  saveSupplierCapabilities,
  listSuppliers,
  removeSupplier,
  saveSupplier,
} from "../../services/suppliers/supplierService.js";
import { getAuthUser } from "../../middleware/auth.middleware.js";
import { isAdminRole } from "../../services/auth/authConstants.js";
import {
  MASTER_STATUSES,
  type SupplierCapabilitiesInput,
  type SupplierInput,
} from "../../types/masters.js";
import { HTTP_STATUS } from "../../utils/errors/index.js";

export const handleListSuppliers = async (
  request: Request,
  response: Response,
) => {
  const query = isAdminRole(getAuthUser(request).role)
    ? request.query
    : { ...request.query, status: MASTER_STATUSES.ACTIVE };
  response.json(await listSuppliers(query));
};

export const handleGetSupplier = async (
  request: Request,
  response: Response,
) => {
  response.json(await getSupplier(Number(request.params.id)));
};

export const handleCreateSupplier = async (
  request: Request,
  response: Response,
) => {
  const created = await createSupplier(request.body as SupplierInput);
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleUpdateSupplier = async (
  request: Request,
  response: Response,
) => {
  const updated = await saveSupplier(
    Number(request.params.id),
    request.body as SupplierInput,
  );
  response.json(updated);
};

export const handleDeleteSupplier = async (
  request: Request,
  response: Response,
) => {
  await removeSupplier(Number(request.params.id));
  response.status(HTTP_STATUS.NO_CONTENT).send();
};

export const handleGetSupplierCapabilities = async (
  request: Request,
  response: Response,
) => {
  response.json(await getSupplierCapabilities(Number(request.params.id)));
};

export const handleSaveSupplierCapabilities = async (
  request: Request,
  response: Response,
) => {
  response.json(
    await saveSupplierCapabilities(
      Number(request.params.id),
      request.body as SupplierCapabilitiesInput,
    ),
  );
};
