import type { NextFunction, Request, Response } from "express";
import { USER_ROLES } from "../services/auth/authConstants.js";
import { verifyAccessToken } from "../services/auth/jwt.js";
import type { AuthUser } from "../types/express.js";
import { AppError, isAppError, HTTP_STATUS } from "../utils/errors/index.js";
import { extractBearerToken } from "./bearerToken.js";

const attachAuthUser = (request: Request) => {
  const token = extractBearerToken(request.headers.authorization);
  if (!token) {
    throw AppError(HTTP_STATUS.UNAUTHORIZED, "Unauthorized.", {
      code: "UNAUTHORIZED",
    });
  }

  request.authUser = verifyAccessToken(token);
};

const forwardAuthError = (error: unknown, next: NextFunction) => {
  if (isAppError(error)) {
    next(error);
    return;
  }

  next(AppError(HTTP_STATUS.UNAUTHORIZED, "Unauthorized.", {
    code: "UNAUTHORIZED",
  }));
};

export const getAuthUser = (request: Request): AuthUser => {
  if (!request.authUser) {
    throw AppError(HTTP_STATUS.UNAUTHORIZED, "Unauthorized.", {
      code: "UNAUTHORIZED",
    });
  }

  return request.authUser;
};

export const requireAuth = (
  request: Request,
  _response: Response,
  next: NextFunction,
) => {
  try {
    attachAuthUser(request);
    next();
  } catch (error) {
    forwardAuthError(error, next);
  }
};

export const requireAdminOrSuperAdmin = (
  request: Request,
  _response: Response,
  next: NextFunction,
) => {
  try {
    attachAuthUser(request);

    const role = request.authUser?.role;
    if (role !== USER_ROLES.ADMIN && role !== USER_ROLES.SUPER_ADMIN) {
      throw AppError(HTTP_STATUS.FORBIDDEN, "Admin access required.", {
        code: "FORBIDDEN",
      });
    }

    next();
  } catch (error) {
    forwardAuthError(error, next);
  }
};

export const requireSuperAdmin = (
  request: Request,
  _response: Response,
  next: NextFunction,
) => {
  try {
    attachAuthUser(request);

    if (request.authUser?.role !== USER_ROLES.SUPER_ADMIN) {
      throw AppError(HTTP_STATUS.FORBIDDEN, "Super admin access required.", {
        code: "FORBIDDEN",
      });
    }

    next();
  } catch (error) {
    forwardAuthError(error, next);
  }
};
