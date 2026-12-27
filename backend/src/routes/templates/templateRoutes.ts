import { Router } from "express";
import {
  handleCreateTemplate,
  handleDeactivateTemplate,
  handleGetTemplate,
  handleListFieldCatalog,
  handleListTemplates,
  handleSetTemplatePrimary,
  handleSuggestTemplateFields,
  handleUpdateTemplate,
} from "../../controllers/templates/templateController.js";
import { uploadRfqDocumentFile } from "../../middleware/rfqDocumentUpload.js";
import {
  requireAdminOrSuperAdmin,
  requireAuth,
} from "../../middleware/auth.middleware.js";
import { validate } from "../../validators/_shared/index.js";
import {
  listTemplatesQuerySchema,
  templateFormSchema,
  templateIdParamsSchema,
  templatePrimarySchema,
} from "../../validators/templates/templateValidators.js";

export const templateRouter = Router();

// Everyone picks active templates on their RFQs (the list); only admins open,
// build or change templates.
templateRouter.get(
  "/field-catalog",
  requireAdminOrSuperAdmin,
  handleListFieldCatalog,
);

templateRouter.get(
  "/",
  requireAuth,
  validate({ query: listTemplatesQuerySchema }),
  handleListTemplates,
);

templateRouter.post(
  "/",
  requireAdminOrSuperAdmin,
  validate({ body: templateFormSchema }),
  handleCreateTemplate,
);

// Reads a sample RFQ and suggests fields; nothing is stored.
templateRouter.post(
  "/suggest-fields",
  requireAdminOrSuperAdmin,
  uploadRfqDocumentFile,
  handleSuggestTemplateFields,
);

templateRouter.get(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: templateIdParamsSchema }),
  handleGetTemplate,
);

templateRouter.put(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: templateIdParamsSchema, body: templateFormSchema }),
  handleUpdateTemplate,
);

templateRouter.patch(
  "/:id/primary",
  requireAdminOrSuperAdmin,
  validate({ params: templateIdParamsSchema, body: templatePrimarySchema }),
  handleSetTemplatePrimary,
);

templateRouter.delete(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: templateIdParamsSchema }),
  handleDeactivateTemplate,
);
