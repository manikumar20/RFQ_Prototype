import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type FieldProps = {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  className?: string;
  children: ReactNode;
};

export const Field = ({
  id,
  label,
  required,
  error,
  className,
  children,
}: FieldProps) => (
  <div className={cn("space-y-2", className)}>
    <Label htmlFor={id} className={error ? "text-destructive" : undefined}>
      {label}
      {required ? (
        <span className="text-destructive" aria-hidden="true">
          {" "}
          *
        </span>
      ) : null}
    </Label>
    {children}
    {error ? (
      <p id={`${id}-error`} className="text-xs text-destructive" role="alert">
        {error}
      </p>
    ) : null}
  </div>
);

type PageStatusProps = {
  loading?: boolean;
  error?: string | null;
  empty?: string | null;
};

export const PageStatus = ({ loading, error, empty }: PageStatusProps) => {
  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (error) {
    return (
      <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
        {error}
      </p>
    );
  }
  if (empty) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }
  return null;
};

type PageActionsProps = {
  children: ReactNode;
  className?: string;
};

export const PageActions = ({ children, className }: PageActionsProps) => (
  <div className={cn("flex shrink-0 flex-wrap items-center gap-2", className)}>
    {children}
  </div>
);
