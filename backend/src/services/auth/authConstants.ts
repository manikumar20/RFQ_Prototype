export const USER_ROLES = {
  SUPER_ADMIN: 1,
  ADMIN: 2,
  USER: 3,
} as const;

export type UserRole = 1 | 2 | 3;

/** Super Admin and Admin (manager); USER is an employee. */
export const isAdminRole = (role: UserRole) =>
  role === USER_ROLES.ADMIN || role === USER_ROLES.SUPER_ADMIN;

export const AUTH_LIMITS = {
  MIN_PASSWORD_LENGTH: 8,
  BCRYPT_ROUNDS: 12,
};

export const INVALID_CREDENTIALS_MESSAGE = "Invalid email or password.";

export const isUserRole = (role: unknown): role is UserRole => {
  const value = Number(role);
  return (
    value === USER_ROLES.SUPER_ADMIN ||
    value === USER_ROLES.ADMIN ||
    value === USER_ROLES.USER
  );
};

export const toUserRole = (role: unknown): UserRole | undefined => {
  const value = Number(role);
  return isUserRole(value) ? value : undefined;
};
