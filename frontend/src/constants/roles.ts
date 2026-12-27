export const USER_ROLES = {
  SUPER_ADMIN: 1,
  ADMIN: 2,
  USER: 3,
} as const;

export type UserRole = 1 | 2 | 3;

export const ROLE_LABELS: Record<UserRole, string> = {
  [USER_ROLES.SUPER_ADMIN]: "Super Admin",
  [USER_ROLES.ADMIN]: "Admin",
  [USER_ROLES.USER]: "User",
};

export const ADMIN_ROLES: UserRole[] = [
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.ADMIN,
];

export const SUPER_ADMIN_ROLES: UserRole[] = [USER_ROLES.SUPER_ADMIN];

/** Only Users can be assigned RFQs, so only they have a queue of their own. */
export const USER_ONLY_ROLES: UserRole[] = [USER_ROLES.USER];

export const ALL_ROLES: UserRole[] = [
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.ADMIN,
  USER_ROLES.USER,
];

export const isAdminRole = (role: UserRole) =>
  role === USER_ROLES.SUPER_ADMIN || role === USER_ROLES.ADMIN;
