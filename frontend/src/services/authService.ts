import { apiRequest } from "@/services/client";
import type { AuthSession, SessionUser } from "@/types/auth";

export const loginRequest = (email: string, password: string) =>
  apiRequest<AuthSession>("/auth/login", {
    method: "POST",
    body: { email, password },
    skipAuthRedirect: true,
  });

export const fetchMe = (options?: { skipAuthRedirect?: boolean }) =>
  apiRequest<{ user: SessionUser }>("/auth/me", {
    skipAuthRedirect: options?.skipAuthRedirect,
  });

export const logoutRequest = () =>
  apiRequest<void>("/auth/logout", {
    method: "POST",
    skipAuthRedirect: true,
  });
