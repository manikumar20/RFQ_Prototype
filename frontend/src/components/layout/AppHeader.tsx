import { Link } from "react-router-dom";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";

type AppHeaderProps = {
  title: string;
  onMenuClick: () => void;
  backTo?: string | null;
  actionsRef: (element: HTMLDivElement | null) => void;
};

export const AppHeader = ({
  title,
  onMenuClick,
  backTo,
  actionsRef,
}: AppHeaderProps) => (
  <header className="flex h-16 items-center justify-between gap-3 border-b bg-card px-3">
    <div className="flex min-w-0 items-center gap-3">
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={onMenuClick}
        aria-label="Open navigation"
      >
        <Menu />
      </Button>
      <h1 className="truncate text-lg font-semibold tracking-tight">{title}</h1>
    </div>
    <div className="flex shrink-0 items-center gap-2">
      {/* Filled by the page through PageHeaderActions. */}
      <div ref={actionsRef} className="flex items-center gap-2" />
      {backTo ? (
        <Button variant="outline" asChild>
          <Link to={backTo}>Back</Link>
        </Button>
      ) : null}
    </div>
  </header>
);
