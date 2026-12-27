import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/useAuth";
import { AppHeader } from "@/components/layout/AppHeader";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { TestModeBanner } from "@/components/layout/TestModeBanner";
import { PageTitleProvider } from "@/components/layout/PageTitle";
import { backPathForPath, titleForPath } from "@/constants/nav";

export const AppLayout = () => {
  const { pathname, state } = useLocation();
  const { user } = useAuth();
  const [navOpen, setNavOpen] = useState(false);
  const [pageTitle, setPageTitle] = useState<string | null>(null);
  const [headerActions, setHeaderActions] = useState<HTMLDivElement | null>(
    null,
  );
  const from =
    state && state instanceof Object && "from" in state
      ? String((state as { from: string }).from)
      : "";

  return (
    <div className="flex h-svh overflow-hidden bg-background">
      <div className="hidden w-64 shrink-0 md:block">
        <div className="fixed inset-y-0 left-0 w-64">
          <AppSidebar />
        </div>
      </div>

      {navOpen ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Close navigation"
            onClick={() => setNavOpen(false)}
          />
          <div className="relative z-50 h-full w-64">
            <AppSidebar onNavigate={() => setNavOpen(false)} />
          </div>
        </div>
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TestModeBanner />
        <AppHeader
          title={pageTitle ?? titleForPath(pathname)}
          onMenuClick={() => setNavOpen(true)}
          backTo={backPathForPath(pathname, from, user?.role)}
          actionsRef={setHeaderActions}
        />
        {/* relative: hidden form inputs that Radix Select/Checkbox position
            absolutely stay inside this scroll area instead of stretching the page. */}
        <main className="relative flex min-h-0 flex-1 flex-col overflow-auto px-3 pb-3 pt-2 md:px-3 md:pb-4 md:pt-2">
          <PageTitleProvider
            value={setPageTitle}
            actionsSlot={headerActions}
          >
            <Outlet />
          </PageTitleProvider>
        </main>
      </div>
    </div>
  );
};
