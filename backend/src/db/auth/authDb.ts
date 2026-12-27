import { getPool } from "../../db/_shared/index.js";
import {
  pagingFromQuery,
  type ListPagingQuery,
  type PagedList,
} from "../../db/_shared/paging.js";
import {
  toUserRole,
  USER_ROLES,
  type UserRole,
} from "../../services/auth/authConstants.js";

const databasePool = getPool();

export type AuthUserRecord = {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  role: UserRole;
  created_at?: Date;
  updated_at?: Date;
};

type AuthUserRow = {
  id: string | number;
  email: string;
  password_hash: string;
  name: string;
  role: string | number;
  created_at?: Date;
  updated_at?: Date;
};

const userColumns = `
  id, email, password_hash, name, role, created_at, updated_at
`;

const mapUser = (row: AuthUserRow | undefined): AuthUserRecord | undefined => {
  if (!row) return undefined;

  const id = Number(row.id);
  const role = toUserRole(row.role);
  if (!Number.isInteger(id) || !role) return undefined;

  return {
    id,
    email: row.email,
    password_hash: row.password_hash,
    name: row.name,
    role,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

export const findUserById = async (
  userId: number,
): Promise<AuthUserRecord | undefined> => {
  const { rows } = await databasePool.query<AuthUserRow>(
    `
      SELECT ${userColumns}
      FROM auth_users
      WHERE id = $1
      LIMIT 1
    `,
    [userId],
  );

  return mapUser(rows[0]);
};

export const findUserByEmail = async (
  email: string,
): Promise<AuthUserRecord | undefined> => {
  const { rows } = await databasePool.query<AuthUserRow>(
    `
      SELECT ${userColumns}
      FROM auth_users
      WHERE email = $1
      LIMIT 1
    `,
    [email],
  );

  return mapUser(rows[0]);
};

export const listUsers = async (): Promise<AuthUserRecord[]> => {
  const { rows } = await databasePool.query<AuthUserRow>(
    `
      SELECT ${userColumns}
      FROM auth_users
      WHERE role = $1
      ORDER BY name ASC
    `,
    [USER_ROLES.USER],
  );

  return rows
    .map((row) => mapUser(row))
    .filter((user): user is AuthUserRecord => Boolean(user));
};

export type ListUsersQuery = ListPagingQuery & {
  q?: string;
};

export type ListedUser = {
  id: number;
  email: string;
  name: string;
  role: UserRole;
};

export const listAllUsers = async (
  query: ListUsersQuery = {},
): Promise<PagedList<ListedUser>> => {
  const { page, pageSize, offset } = pagingFromQuery(query);
  const conditions: string[] = [];
  const values: unknown[] = [];
  let index = 1;

  const search = query.q?.trim();
  if (search) {
    conditions.push(
      `(
        u.name ILIKE $${index}
        OR u.email ILIKE $${index}
        OR roles.name ILIKE $${index}
        OR u.role::text ILIKE $${index}
      )`,
    );
    values.push(`%${search}%`);
    index += 1;
  }

  const where =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const countResult = await databasePool.query<{ total: string | number }>(
    `
      SELECT COUNT(*)::int AS total
      FROM auth_users u
      LEFT JOIN roles ON roles.id = u.role
      ${where}
    `,
    values,
  );

  const { rows } = await databasePool.query<{
    id: string | number;
    email: string;
    name: string;
    role: string | number;
  }>(
    `
      SELECT u.id, u.email, u.name, u.role
      FROM auth_users u
      LEFT JOIN roles ON roles.id = u.role
      ${where}
      ORDER BY u.role ASC, u.name ASC
      LIMIT $${index++} OFFSET $${index}
    `,
    [...values, pageSize, offset],
  );

  const items = rows
    .map((row) => {
      const id = Number(row.id);
      const role = toUserRole(row.role);
      if (!Number.isInteger(id) || !role) return undefined;
      return { id, email: row.email, name: row.name, role };
    })
    .filter((user): user is ListedUser => Boolean(user));

  return {
    items,
    total: Number(countResult.rows[0]?.total ?? 0),
    page,
    pageSize,
  };
};

export const insertUser = async (input: {
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
}): Promise<AuthUserRecord> => {
  const { rows } = await databasePool.query<AuthUserRow>(
    `
      INSERT INTO auth_users (email, password_hash, name, role)
      VALUES ($1, $2, $3, $4)
      RETURNING ${userColumns}
    `,
    [input.email, input.passwordHash, input.name, input.role],
  );

  const user = mapUser(rows[0]);
  if (!user) {
    throw new Error("Failed to create user.");
  }
  return user;
};

export const updateUser = async (
  userId: number,
  input: {
    email: string;
    name: string;
    role: UserRole;
    passwordHash?: string;
  },
): Promise<AuthUserRecord | undefined> => {
  const { rows } = await databasePool.query<AuthUserRow>(
    input.passwordHash
      ? `
          UPDATE auth_users
          SET
            email = $2,
            name = $3,
            role = $4,
            password_hash = $5,
            updated_at = NOW()
          WHERE id = $1
          RETURNING ${userColumns}
        `
      : `
          UPDATE auth_users
          SET
            email = $2,
            name = $3,
            role = $4,
            updated_at = NOW()
          WHERE id = $1
          RETURNING ${userColumns}
        `,
    input.passwordHash
      ? [
          userId,
          input.email,
          input.name,
          input.role,
          input.passwordHash,
        ]
      : [userId, input.email, input.name, input.role],
  );

  return mapUser(rows[0]);
};

export const deleteUser = async (userId: number): Promise<boolean> => {
  const { rowCount } = await databasePool.query(
    `
      DELETE FROM auth_users
      WHERE id = $1
    `,
    [userId],
  );
  return (rowCount ?? 0) > 0;
};
