import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../../config/env.js";
import { toUserRole } from "../../services/auth/authConstants.js";
import type { AuthUser } from "../../types/express.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";

type TokenPayload = {
  sub?: string | number;
  email?: string;
  name?: string;
  role?: unknown;
  iat?: number;
  exp?: number;
};

export const signAccessToken = (user: AuthUser): string =>
  jwt.sign(
    {
      sub: String(user.sub),
      email: user.email,
      name: user.name,
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as SignOptions["expiresIn"] },
  );

export const verifyAccessToken = (token: string): AuthUser => {
  const payload = jwt.verify(token, env.jwtSecret) as TokenPayload;
  const sub = Number(payload.sub);
  const role = toUserRole(payload.role);

  if (!Number.isInteger(sub) || sub < 1 || !payload.email || !role) {
    throw AppError(HTTP_STATUS.UNAUTHORIZED, "Invalid token.", {
      code: "INVALID_TOKEN",
    });
  }

  return {
    sub,
    email: payload.email,
    name: payload.name ?? "",
    role,
  };
};
