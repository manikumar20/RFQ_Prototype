import fs from "node:fs/promises";
import type { Request, Response } from "express";
import { FIELD_LEVELS } from "../../config/fieldCatalog.js";
import { getAuthUser } from "../../middleware/auth.middleware.js";
import { isAdminRole } from "../../services/auth/authConstants.js";
import { suggestTemplateFields } from "../../services/templates/fieldSuggestion.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import {
  createLineItemTemplate,
  deactivateLineItemTemplate,
  getFieldCatalog,
  getLineItemTemplate,
  listLineItemTemplates,
  saveLineItemTemplate,
  setLineItemTemplatePrimary,
} from "../../services/templates/templateService.js";
import type { TemplateInput } from "../../types/templates.js";

/** The sample document is only read, never kept. */
export const handleSuggestTemplateFields = async (
  request: Request,
  response: Response,
) => {
  const file = request.file;
  if (!file) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Choose a file.", {
      code: "FILE_REQUIRED",
    });
  }
  try {
    response.json(await suggestTemplateFields(file.path, file.originalname));
  } catch (error) {
    console.error(`Field suggestion failed for "${file.originalname}".`, error);
    throw error;
  } finally {
    await fs.unlink(file.path).catch(() => undefined);
  }
};

export const handleListFieldCatalog = async (
  request: Request,
  response: Response,
) => {
  const level =
    (request.query as { level?: string }).level === FIELD_LEVELS.RFQ
      ? FIELD_LEVELS.RFQ
      : FIELD_LEVELS.LINE;
  response.json(await getFieldCatalog(level));
};

export const handleListTemplates = async (
  request: Request,
  response: Response,
) => {
  // Users only pick active templates on their RFQs.
  const includeInactive =
    isAdminRole(getAuthUser(request).role) &&
    (request.query as { includeInactive?: string }).includeInactive === "true";
  response.json(await listLineItemTemplates(includeInactive));
};

export const handleGetTemplate = async (
  request: Request,
  response: Response,
) => {
  response.json(await getLineItemTemplate(Number(request.params.id)));
};

export const handleCreateTemplate = async (
  request: Request,
  response: Response,
) => {
  const created = await createLineItemTemplate(
    request.body as TemplateInput,
    getAuthUser(request),
  );
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleUpdateTemplate = async (
  request: Request,
  response: Response,
) => {
  const updated = await saveLineItemTemplate(
    Number(request.params.id),
    request.body as TemplateInput,
    getAuthUser(request),
  );
  response.json(updated);
};

export const handleSetTemplatePrimary = async (
  request: Request,
  response: Response,
) => {
  const updated = await setLineItemTemplatePrimary(
    Number(request.params.id),
    (request.body as { isPrimary: boolean }).isPrimary,
    getAuthUser(request),
  );
  response.json(updated);
};

export const handleDeactivateTemplate = async (
  request: Request,
  response: Response,
) => {
  await deactivateLineItemTemplate(
    Number(request.params.id),
    getAuthUser(request),
  );
  response.status(HTTP_STATUS.NO_CONTENT).send();
};
