import bcrypt from "bcryptjs";
import {
  deleteUser as deleteUserRow,
  findUserByEmail,
  findUserById,
  insertUser,
  listAllUsers as listAllUserRows,
  listUsers as listAssignableUserRows,
  updateUser as updateUserRow,
  type AuthUserRecord,
  type ListUsersQuery,
} from "../../db/auth/authDb.js";
import type { PagedList } from "../../db/_shared/paging.js";
import {
  AUTH_LIMITS,
  USER_ROLES,
  type UserRole,
} from "../auth/authConstants.js";
import type { AuthUser } from "../../types/auth.js";
import type { User } from "../../types/rfq.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";

export type CreateUserInput = {
  name: string;
  email: string;
  role: UserRole;
  password: string;
};

export type UpdateUserInput = {
  name: string;
  email: string;
  role: UserRole;
  password?: string;
};

const mapUser = (user: AuthUserRecord | User): User => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
});

const assertCanManageRole = (authUser: AuthUser, role: UserRole) => {
  if (
    role === USER_ROLES.SUPER_ADMIN &&
    authUser.role !== USER_ROLES.SUPER_ADMIN
  ) {
    throw AppError(
      HTTP_STATUS.FORBIDDEN,
      "Only a Super Admin can manage Super Admin users.",
      { code: "FORBIDDEN" },
    );
  }
};

const assertEmailAvailable = async (email: string, exceptUserId?: number) => {
  const existing = await findUserByEmail(email);
  if (existing && existing.id !== exceptUserId) {
    throw AppError(HTTP_STATUS.CONFLICT, "Email already exists.", {
      code: "USER_EMAIL_NOT_UNIQUE",
    });
  }
};

const hashPassword = (password: string) =>
  bcrypt.hash(password, AUTH_LIMITS.BCRYPT_ROUNDS);

/** Role = User only, for RFQ assign. */
export const listAssignableUsers = async (): Promise<{ items: User[] }> => {
  const users = await listAssignableUserRows();
  return { items: users.map(mapUser) };
};

export const listUsers = async (
  query: ListUsersQuery = {},
): Promise<PagedList<User>> => {
  const result = await listAllUserRows(query);
  return {
    ...result,
    items: result.items.map(mapUser),
  };
};

export const getUser = async (userId: number) => {
  const user = await findUserById(userId);
  if (!user) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "User not found.", {
      code: "USER_NOT_FOUND",
    });
  }
  return mapUser(user);
};

export const createUser = async (authUser: AuthUser, input: CreateUserInput) => {
  assertCanManageRole(authUser, input.role);
  await assertEmailAvailable(input.email);

  const created = await insertUser({
    email: input.email,
    passwordHash: await hashPassword(input.password),
    name: input.name,
    role: input.role,
  });
  return mapUser(created);
};

export const updateUser = async (
  authUser: AuthUser,
  userId: number,
  input: UpdateUserInput,
) => {
  const existing = await findUserById(userId);
  if (!existing) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "User not found.", {
      code: "USER_NOT_FOUND",
    });
  }

  assertCanManageRole(authUser, input.role);
  await assertEmailAvailable(input.email, userId);

  const password = input.password?.trim();
  const updated = await updateUserRow(userId, {
    email: input.email,
    name: input.name,
    role: input.role,
    passwordHash: password ? await hashPassword(password) : undefined,
  });
  if (!updated) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "User not found.", {
      code: "USER_NOT_FOUND",
    });
  }
  return mapUser(updated);
};

export const deleteUser = async (authUser: AuthUser, userId: number) => {
  if (authUser.sub === userId) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "You cannot delete your own account.",
      { code: "CANNOT_DELETE_SELF" },
    );
  }

  const existing = await findUserById(userId);
  if (!existing) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "User not found.", {
      code: "USER_NOT_FOUND",
    });
  }

  assertCanManageRole(authUser, existing.role);

  const deleted = await deleteUserRow(userId);
  if (!deleted) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "User not found.", {
      code: "USER_NOT_FOUND",
    });
  }
};
