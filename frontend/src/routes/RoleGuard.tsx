import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";
import { homePathForRole } from "@/constants/nav";
import { PATHS } from "@/constants/paths";
import type { UserRole } from "@/constants/roles";

type RoleGuardProps = {
  roles: UserRole[];
};

export const RoleGuard = ({ roles }: RoleGuardProps) => {
  const { user } = useAuth();

  if (!user || !roles.includes(user.role)) {
    return (
      <Navigate to={user ? homePathForRole(user.role) : PATHS.LOGIN} replace />
    );
  }

  return <Outlet />;
};
