import { Router } from "express";
import {
  handleCreateSupplier,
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
import { validate } from "../../validators/_shared/index.js";
import {
  listQuerySchema,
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
  handleGetSupplierCapabilities,
  handleSaveSupplierCapabilities,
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
