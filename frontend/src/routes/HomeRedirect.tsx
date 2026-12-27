import { Navigate } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";
import { homePathForRole } from "@/constants/nav";
import { PATHS } from "@/constants/paths";

export const HomeRedirect = () => {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to={PATHS.LOGIN} replace />;
  }

  return <Navigate to={homePathForRole(user.role)} replace />;
};
