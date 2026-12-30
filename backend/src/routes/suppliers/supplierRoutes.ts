import { Router } from "express";
import {
  handleCreateCertificate,
  handleCreateSupplier,
  handleDeleteCertificate,
  handleDownloadCertificateDocument,
  handleImportCertificates,
  handleListCertificates,
  handleListRestrictions,
  handleSaveRestrictions,
  handleUpdateCertificate,
  handleUploadCertificateDocument,
  handleDeleteSupplier,
  handleGetSupplier,
  handleGetSupplierCapabilities,
  handleSaveSupplierCapabilities,
  handleListSuppliers,
  handleUpdateSupplier,
} from "../../controllers/suppliers/supplierController.js";
import {
  requireAdminOrSuperAdmin,
  requireAuth,
} from "../../middleware/auth.middleware.js";
import { uploadRfqDocumentFile } from "../../middleware/rfqDocumentUpload.js";
import { validate } from "../../validators/_shared/index.js";
import {
  certificateImportSchema,
  certificateParamsSchema,
  certificateSchema,
  listQuerySchema,
  restrictionsSchema,
  supplierCapabilitiesSchema,
  supplierFormSchema,
  supplierIdParamsSchema,
} from "../../validators/masters/mastersValidators.js";

export const supplierRouter = Router();

// Users pick suppliers on their RFQs' Suppliers tab (active ones only); the
// rest of the Suppliers master is admin only.
supplierRouter.get(
  "/",
  requireAuth,
  validate({ query: listQuerySchema }),
  handleListSuppliers,
);

supplierRouter.post(
  "/",
  requireAdminOrSuperAdmin,
  validate({ body: supplierFormSchema }),
  handleCreateSupplier,
);

supplierRouter.get(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: supplierIdParamsSchema }),
  handleGetSupplier,
);

supplierRouter.patch(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: supplierIdParamsSchema, body: supplierFormSchema }),
  handleUpdateSupplier,
);

supplierRouter.delete(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: supplierIdParamsSchema }),
  handleDeleteSupplier,
);

supplierRouter.post(
  "/certificates/import",
  requireAdminOrSuperAdmin,
  validate({ body: certificateImportSchema }),
  handleImportCertificates,
);

supplierRouter.get(
  "/:id/certificates",
  requireAdminOrSuperAdmin,
  validate({ params: supplierIdParamsSchema }),
  handleListCertificates,
);

supplierRouter.post(
  "/:id/certificates",
  requireAdminOrSuperAdmin,
  validate({ params: supplierIdParamsSchema, body: certificateSchema }),
  handleCreateCertificate,
);

supplierRouter.patch(
  "/:id/certificates/:certificateId",
  requireAdminOrSuperAdmin,
  validate({ params: certificateParamsSchema, body: certificateSchema }),
  handleUpdateCertificate,
);

supplierRouter.delete(
  "/:id/certificates/:certificateId",
  requireAdminOrSuperAdmin,
  validate({ params: certificateParamsSchema }),
  handleDeleteCertificate,
);

supplierRouter.post(
  "/:id/certificates/:certificateId/document",
  requireAdminOrSuperAdmin,
  validate({ params: certificateParamsSchema }),
  uploadRfqDocumentFile,
  handleUploadCertificateDocument,
);

supplierRouter.get(
  "/:id/certificates/:certificateId/document",
  requireAdminOrSuperAdmin,
  validate({ params: certificateParamsSchema }),
  handleDownloadCertificateDocument,
);

// Categories and regions the supplier cannot supply.
supplierRouter.get(
  "/:id/restrictions",
  requireAdminOrSuperAdmin,
  validate({ params: supplierIdParamsSchema }),
  handleListRestrictions,
);

supplierRouter.put(
  "/:id/restrictions",
  requireAdminOrSuperAdmin,
  validate({ params: supplierIdParamsSchema, body: restrictionsSchema }),
  handleSaveRestrictions,
);

// Makers (with spares flag) and categories used by supplier matching.
supplierRouter.get(
  "/:id/capabilities",
  requireAdminOrSuperAdmin,
  validate({ params: supplierIdParamsSchema }),
  handleGetSupplierCapabilities,
);

supplierRouter.put(
  "/:id/capabilities",
  requireAdminOrSuperAdmin,
  validate({ params: supplierIdParamsSchema, body: supplierCapabilitiesSchema }),
  handleSaveSupplierCapabilities,
);
