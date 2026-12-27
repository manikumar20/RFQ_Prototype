import { Router } from "express";
import { validate } from "../../validators/_shared/index.js";
import {
  handleGetMe,
  handleLogin,
  handleLogout,
} from "../../controllers/auth/authController.js";
import { loginSchema } from "../../validators/auth/authValidators.js";
import { requireAuth } from "../../middleware/auth.middleware.js";
import {
  handleGoogleCallback,
  handleMicrosoftCallback,
} from "../../controllers/mail/mailController.js";

export const authRouter = Router();

authRouter.get("/microsoft/callback", handleMicrosoftCallback);
authRouter.get("/google/callback", handleGoogleCallback);
authRouter.post("/login", validate({ body: loginSchema }), handleLogin);
authRouter.get("/me", requireAuth, handleGetMe);
authRouter.post("/logout", requireAuth, handleLogout);
