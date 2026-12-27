import { z } from "zod";
import { MAX_PAGE_SIZE } from "../../db/_shared/paging.js";
import {
  AUTH_LIMITS,
  USER_ROLES,
} from "../../services/auth/authConstants.js";

const roleSchema = z.coerce.number().pipe(
  z.union([
    z.literal(USER_ROLES.SUPER_ADMIN),
    z.literal(USER_ROLES.ADMIN),
    z.literal(USER_ROLES.USER),
  ]),
);

const passwordSchema = z
  .string()
  .min(
    AUTH_LIMITS.MIN_PASSWORD_LENGTH,
    `Password must be at least ${AUTH_LIMITS.MIN_PASSWORD_LENGTH} characters.`,
  );

export const userIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const listUsersQuerySchema = z.object({
  q: z.string().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(1, "Name is required."),
  email: z
    .string()
    .trim()
    .min(1, "Email is required.")
    .email("Please enter a valid email address.")
    .transform((value) => value.toLowerCase()),
  role: roleSchema,
  password: passwordSchema,
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(1, "Name is required."),
  email: z
    .string()
    .trim()
    .min(1, "Email is required.")
    .email("Please enter a valid email address.")
    .transform((value) => value.toLowerCase()),
  role: roleSchema,
  password: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    passwordSchema.optional(),
  ),
});
