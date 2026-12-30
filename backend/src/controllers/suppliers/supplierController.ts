import fs from "node:fs";
import type { Request, Response } from "express";
import { storedFilePath } from "../../services/rfq/documentFiles.js";
import {
  attachCertificateDocument,
  getCertificateDocument,
  getCertificates,
  getRestrictions,
  importCertificates,
  removeCertificate,
  saveCertificate,
  saveRestrictions,
} from "../../services/suppliers/complianceService.js";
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
  type SupplierCertificateInput,
  type SupplierInput,
  type SupplierRestrictionInput,
} from "../../types/masters.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";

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
  const created = await createSupplier(
    request.body as SupplierInput,
    getAuthUser(request).sub,
  );
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleUpdateSupplier = async (
  request: Request,
  response: Response,
) => {
  const updated = await saveSupplier(
    Number(request.params.id),
    request.body as SupplierInput,
    getAuthUser(request).sub,
  );
  response.json(updated);
};

export const handleDeleteSupplier = async (
  request: Request,
  response: Response,
) => {
  await removeSupplier(Number(request.params.id), getAuthUser(request).sub);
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
      getAuthUser(request).sub,
    ),
  );
};

export const handleListCertificates = async (
  request: Request,
  response: Response,
) => {
  response.json(await getCertificates(Number(request.params.id)));
};

export const handleCreateCertificate = async (
  request: Request,
  response: Response,
) => {
  const created = await saveCertificate(
    Number(request.params.id),
    null,
    request.body as SupplierCertificateInput,
    getAuthUser(request).sub,
  );
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleUpdateCertificate = async (
  request: Request,
  response: Response,
) => {
  response.json(
    await saveCertificate(
      Number(request.params.id),
      Number(request.params.certificateId),
      request.body as SupplierCertificateInput,
      getAuthUser(request).sub,
    ),
  );
};

export const handleDeleteCertificate = async (
  request: Request,
  response: Response,
) => {
  await removeCertificate(
    Number(request.params.id),
    Number(request.params.certificateId),
    getAuthUser(request).sub,
  );
  response.status(HTTP_STATUS.NO_CONTENT).send();
};

export const handleUploadCertificateDocument = async (
  request: Request,
  response: Response,
) => {
  const { file } = request;
  if (!file) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Choose a file to upload.", {
      code: "FILE_REQUIRED",
    });
  }
  response.json(
    await attachCertificateDocument(
      Number(request.params.id),
      Number(request.params.certificateId),
      { originalName: file.originalname, storedName: file.filename },
      getAuthUser(request).sub,
    ),
  );
};

export const handleDownloadCertificateDocument = async (
  request: Request,
  response: Response,
) => {
  const { storedName, documentName } = await getCertificateDocument(
    Number(request.params.id),
    Number(request.params.certificateId),
  );
  const filePath = storedFilePath(storedName);
  if (!fs.existsSync(filePath)) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Document file is missing.", {
      code: "DOCUMENT_FILE_MISSING",
    });
  }
  response.download(filePath, documentName);
};

export const handleImportCertificates = async (
  request: Request,
  response: Response,
) => {
  const { csv } = request.body as { csv: string };
  response.json(await importCertificates(csv, getAuthUser(request).sub));
};

export const handleListRestrictions = async (
  request: Request,
  response: Response,
) => {
  response.json(await getRestrictions(Number(request.params.id)));
};

export const handleSaveRestrictions = async (
  request: Request,
  response: Response,
) => {
  const { restrictions } = request.body as {
    restrictions: SupplierRestrictionInput[];
  };
  response.json(
    await saveRestrictions(
      Number(request.params.id),
      restrictions,
      getAuthUser(request).sub,
    ),
  );
};
