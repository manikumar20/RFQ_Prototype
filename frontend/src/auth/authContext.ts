import { createContext } from "react";
import type { SessionUser } from "@/types/auth";

export type AuthContextValue = {
  user: SessionUser | null;
  isAuthenticated: boolean;
  isReady: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);
