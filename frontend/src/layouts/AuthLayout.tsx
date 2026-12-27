import { Outlet } from "react-router-dom";

export const AuthLayout = () => (
  <div className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
    <div className="w-full max-w-md">
      <Outlet />
    </div>
  </div>
);
