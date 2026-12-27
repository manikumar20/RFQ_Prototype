import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";
import { PATHS } from "@/constants/paths";

export const AuthGuard = () => {
  const { isAuthenticated, isReady } = useAuth();
  const location = useLocation();

  if (!isReady) {
    return (
      <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate to={PATHS.LOGIN} replace state={{ from: location.pathname }} />
    );
  }

  return <Outlet />;
};
