import type { UserRole } from "@/constants/roles";

export type SessionUser = {
  id: number;
  email: string;
  name: string;
  role: UserRole;
};

export type AuthSession = {
  accessToken: string;
  user: SessionUser;
};
