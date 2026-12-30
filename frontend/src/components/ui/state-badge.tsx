import { STATE_TONES } from "@/constants/approvals";
import { cn } from "@/lib/utils";

export const StateBadge = ({
  state,
  children,
}: {
  state: keyof typeof STATE_TONES;
  children: string;
}) => (
  <span
    className={cn(
      "inline-flex shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
      STATE_TONES[state],
    )}
  >
    {children}
  </span>
);
