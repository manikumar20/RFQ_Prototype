import { Router } from "express";
import {
  handleCreateUser,
  handleDeleteUser,
  handleGetUser,
  handleListAssignableUsers,
  handleListUsers,
  handleUpdateUser,
} from "../../controllers/users/usersController.js";
import {
  requireAdminOrSuperAdmin,
  requireSuperAdmin,
} from "../../middleware/auth.middleware.js";
import { validate } from "../../validators/_shared/index.js";
import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  userIdParamsSchema,
} from "../../validators/users/usersValidators.js";

export const usersRouter = Router();

// RFQ assign dropdown (Admin + Super Admin) — not the Users master section
usersRouter.get(
  "/assignable",
  requireAdminOrSuperAdmin,
  handleListAssignableUsers,
);

// Users master section — Super Admin only
usersRouter.get(
  "/",
  requireSuperAdmin,
  validate({ query: listUsersQuerySchema }),
  handleListUsers,
);

usersRouter.post(
  "/",
  requireSuperAdmin,
  validate({ body: createUserSchema }),
  handleCreateUser,
);

usersRouter.get(
  "/:id",
  requireSuperAdmin,
  validate({ params: userIdParamsSchema }),
  handleGetUser,
);

usersRouter.patch(
  "/:id",
  requireSuperAdmin,
  validate({
    params: userIdParamsSchema,
    body: updateUserSchema,
  }),
  handleUpdateUser,
);

usersRouter.delete(
  "/:id",
  requireSuperAdmin,
  validate({ params: userIdParamsSchema }),
  handleDeleteUser,
);
