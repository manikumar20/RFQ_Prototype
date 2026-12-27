import bcrypt from "bcryptjs";
import {
  findUserByEmail,
  findUserById,
  type AuthUserRecord,
} from "../../db/auth/authDb.js";
import type { AuthUser } from "../../types/auth.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { INVALID_CREDENTIALS_MESSAGE } from "./authConstants.js";
import { signAccessToken } from "./jwt.js";

export type AuthSession = {
  accessToken: string;
  user: {
    id: number;
    email: string;
    name: string;
    role: AuthUser["role"];
  };
};

const toAuthUser = (user: AuthUserRecord): AuthUser => ({
  sub: user.id,
  email: user.email,
  name: user.name,
  role: user.role,
});

const issueSession = (user: AuthUserRecord): AuthSession => {
  const authUser = toAuthUser(user);
  return {
    accessToken: signAccessToken(authUser),
    user: {
      id: authUser.sub,
      email: authUser.email,
      name: authUser.name,
      role: authUser.role,
    },
  };
};

export const loginWithEmail = async (
  email?: string,
  password?: string,
): Promise<AuthSession> => {
  const normalizedEmail = email?.trim()?.toLowerCase() ?? "";
  const normalizedPassword = password ?? "";

  if (!normalizedEmail || !normalizedPassword) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Email and password are required.",
      { code: "INVALID_LOGIN_BODY" },
    );
  }

  const user = await findUserByEmail(normalizedEmail);

  if (!user) {
    throw AppError(HTTP_STATUS.UNAUTHORIZED, INVALID_CREDENTIALS_MESSAGE, {
      code: "INVALID_CREDENTIALS",
    });
  }

  const passwordMatches = await bcrypt.compare(
    normalizedPassword,
    user.password_hash,
  );

  if (!passwordMatches) {
    throw AppError(HTTP_STATUS.UNAUTHORIZED, INVALID_CREDENTIALS_MESSAGE, {
      code: "INVALID_CREDENTIALS",
    });
  }

  return issueSession(user);
};

export const getMeFromAuthUser = async (authUser: AuthUser) => {
  const user = await findUserById(authUser.sub);

  if (!user) {
    throw AppError(HTTP_STATUS.UNAUTHORIZED, "Unauthorized.", {
      code: "UNAUTHORIZED",
    });
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
};
