import { Router } from "express";
import {
  handleCreateManufacturer,
  handleDeleteManufacturer,
  handleGetManufacturer,
  handleListManufacturers,
  handleUpdateManufacturer,
} from "../../controllers/manufacturers/manufacturerController.js";
import { requireAdminOrSuperAdmin } from "../../middleware/auth.middleware.js";
import { validate } from "../../validators/_shared/index.js";
import {
  listQuerySchema,
  manufacturerFormSchema,
  manufacturerIdParamsSchema,
} from "../../validators/masters/mastersValidators.js";

export const manufacturerRouter = Router();

manufacturerRouter.get(
  "/",
  requireAdminOrSuperAdmin,
  validate({ query: listQuerySchema }),
  handleListManufacturers,
);

manufacturerRouter.post(
  "/",
  requireAdminOrSuperAdmin,
  validate({ body: manufacturerFormSchema }),
  handleCreateManufacturer,
);

manufacturerRouter.get(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: manufacturerIdParamsSchema }),
  handleGetManufacturer,
);

manufacturerRouter.patch(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({
    params: manufacturerIdParamsSchema,
    body: manufacturerFormSchema,
  }),
  handleUpdateManufacturer,
);

manufacturerRouter.delete(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: manufacturerIdParamsSchema }),
  handleDeleteManufacturer,
);
