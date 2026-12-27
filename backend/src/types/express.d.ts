import type { AuthUser } from "./auth.js";

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

export type { AuthUser, UserRole } from "./auth.js";

export {};
