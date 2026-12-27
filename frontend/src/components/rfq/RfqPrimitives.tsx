import { cn } from "@/lib/utils";
import {
  ENQUIRY_STATUSES,
  PRODUCT_MATCH_STATUSES,
  SUPPLIER_MATCH_STATUSES,
} from "@/constants/rfq";

export const SectionHeading = ({ children }: { children: string }) => (
  <p className="mb-2 border-l-2 border-primary pl-2 text-xs font-semibold uppercase tracking-wider text-primary">
    {children}
  </p>
);

export const RestrictionCard = ({
  title,
  message,
}: {
  title: string;
  message: string;
}) => (
  <div className="rounded-lg border bg-muted/40 px-4 py-8 text-center">
    <p className="text-sm font-medium">{title}</p>
    <p className="mt-1 text-sm text-muted-foreground">{message}</p>
  </div>
);

export const statusBadgeClass = (status: string) => {
  if (
    status === PRODUCT_MATCH_STATUSES.CONFIRMED ||
    status === SUPPLIER_MATCH_STATUSES.SELECTED ||
    status === ENQUIRY_STATUSES.SENT
  ) {
    return "border-primary/20 bg-primary/10 text-primary";
  }
  if (status === PRODUCT_MATCH_STATUSES.SUGGESTED) {
    return "border-border bg-muted text-foreground";
  }
  return "border-border bg-muted/60 text-muted-foreground";
};

export const StatusBadge = ({
  status,
  children,
}: {
  status: string;
  children: string;
}) => (
  <span
    className={cn(
      "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium",
      statusBadgeClass(status),
    )}
  >
    {children}
  </span>
);
