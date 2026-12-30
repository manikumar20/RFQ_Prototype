import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";
import { APPROVALS_CHANGED } from "@/components/approvals/ApprovalActions";
import { Button } from "@/components/ui/button";
import { PATHS } from "@/constants/paths";
import { navForRole } from "@/constants/nav";
import { ROLE_LABELS } from "@/constants/roles";
import { cn } from "@/lib/utils";
import { getWorkCounts } from "@/services/approvalService";

type AppSidebarProps = {
  onNavigate?: () => void;
};

const COUNTS_POLL_MS = 60_000;

/** Work waiting for this user, by menu entry. */
const useWorkCounts = (): Record<string, number> => {
  const { pathname } = useLocation();
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    const load = () => void getWorkCounts().then(setCounts).catch(() => undefined);
    load();
    const poll = window.setInterval(load, COUNTS_POLL_MS);
    window.addEventListener(APPROVALS_CHANGED, load);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener(APPROVALS_CHANGED, load);
    };
  }, [pathname]);
  return counts;
};

export const AppSidebar = ({ onNavigate }: AppSidebarProps) => {
  const { user, logout } = useAuth();
  const counts = useWorkCounts();
  const items = user ? navForRole(user.role) : [];

  return (
    <aside className="flex h-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-2 px-5">
        <img
          src="/favicon.svg"
          alt=""
          className="h-8 w-8 rounded-md"
        />
        <div>
          <p className="text-sm font-semibold tracking-tight">RFQ Automation</p>
          <p className="text-xs text-muted-foreground">Platform</p>
        </div>
      </div>
      <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.id}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )
              }
            >
              <Icon className="size-4" />
              {item.label}
              {counts[item.id] ? (
                <span className="ml-auto rounded-full bg-primary px-2 text-xs text-primary-foreground">
                  {counts[item.id]}
                </span>
              ) : null}
            </NavLink>
          );
        })}
      </nav>

      {user ? (
        <div className="mt-auto border-t border-sidebar-border px-4 py-4">
          <NavLink
            to={PATHS.PROFILE}
            onClick={onNavigate}
            className="block rounded-md px-0 py-1 hover:text-sidebar-accent-foreground"
          >
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {ROLE_LABELS[user.role]}
            </p>
          </NavLink>
          <Button
            variant="ghost"
            className="mt-2 h-9 w-full justify-start px-2 text-sidebar-foreground"
            onClick={() => void logout()}
          >
            <LogOut />
            Log out
          </Button>
        </div>
      ) : null}
    </aside>
  );
};
