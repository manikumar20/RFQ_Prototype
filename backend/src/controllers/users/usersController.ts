import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth.middleware.js";
import {
  createUser,
  deleteUser,
  getUser,
  listAssignableUsers,
  listUsers,
  updateUser,
  type CreateUserInput,
  type UpdateUserInput,
} from "../../services/users/usersService.js";
import { HTTP_STATUS } from "../../utils/errors/index.js";

export const handleListAssignableUsers = async (
  _request: Request,
  response: Response,
) => {
  response.json(await listAssignableUsers());
};

export const handleListUsers = async (
  request: Request,
  response: Response,
) => {
  response.json(await listUsers(request.query));
};

export const handleGetUser = async (request: Request, response: Response) => {
  response.json(await getUser(Number(request.params.id)));
};

export const handleCreateUser = async (
  request: Request,
  response: Response,
) => {
  const created = await createUser(
    getAuthUser(request),
    request.body as CreateUserInput,
  );
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleUpdateUser = async (
  request: Request,
  response: Response,
) => {
  const updated = await updateUser(
    getAuthUser(request),
    Number(request.params.id),
    request.body as UpdateUserInput,
  );
  response.json(updated);
};

export const handleDeleteUser = async (
  request: Request,
  response: Response,
) => {
  await deleteUser(getAuthUser(request), Number(request.params.id));
  response.status(HTTP_STATUS.NO_CONTENT).send();
};
