import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth.middleware.js";
import {
  getMeFromAuthUser,
  loginWithEmail,
} from "../../services/auth/authService.js";
import { HTTP_STATUS } from "../../utils/errors/index.js";

export const handleLogin = async (request: Request, response: Response) => {
  const { email, password } = request.body as {
    email: string;
    password: string;
  };
  const session = await loginWithEmail(email, password);
  response.json(session);
};

export const handleGetMe = async (request: Request, response: Response) => {
  const authUser = getAuthUser(request);
  const user = await getMeFromAuthUser(authUser);
  response.json({ user });
};

export const handleLogout = (_request: Request, response: Response) => {
  response.status(HTTP_STATUS.NO_CONTENT).send();
};
