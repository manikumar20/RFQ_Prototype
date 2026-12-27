import type { UserRole } from "../services/auth/authConstants.js";

export type { UserRole };

export type AuthUser = {
  sub: number;
  email: string;
  name: string;
  role: UserRole;
};
