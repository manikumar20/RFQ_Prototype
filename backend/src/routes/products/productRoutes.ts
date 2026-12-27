import { Router } from "express";
import {
  handleCreateProduct,
  handleDeleteProduct,
  handleGetProduct,
  handleListProducts,
  handleUpdateProduct,
} from "../../controllers/products/productController.js";
import { requireAdminOrSuperAdmin } from "../../middleware/auth.middleware.js";
import { validate } from "../../validators/_shared/index.js";
import {
  listQuerySchema,
  productFormSchema,
  productIdParamsSchema,
} from "../../validators/masters/mastersValidators.js";

export const productRouter = Router();

productRouter.get(
  "/",
  requireAdminOrSuperAdmin,
  validate({ query: listQuerySchema }),
  handleListProducts,
);

productRouter.post(
  "/",
  requireAdminOrSuperAdmin,
  validate({ body: productFormSchema }),
  handleCreateProduct,
);

productRouter.get(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: productIdParamsSchema }),
  handleGetProduct,
);

productRouter.patch(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: productIdParamsSchema, body: productFormSchema }),
  handleUpdateProduct,
);

productRouter.delete(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: productIdParamsSchema }),
  handleDeleteProduct,
);
