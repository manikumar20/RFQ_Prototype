import { cn } from "@/lib/utils";

type SwitchProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  "aria-label": string;
};

export const Switch = ({
  checked,
  onCheckedChange,
  disabled = false,
  ...props
}: SwitchProps) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={props["aria-label"]}
    disabled={disabled}
    className={cn(
      "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
      checked ? "bg-primary" : "bg-input",
    )}
    onClick={(event) => {
      event.stopPropagation();
      onCheckedChange(!checked);
    }}
    onKeyDown={(event) => event.stopPropagation()}
  >
    <span
      className={cn(
        "inline-block size-4 rounded-full bg-background shadow transition-transform",
        checked ? "translate-x-[18px]" : "translate-x-0.5",
      )}
    />
  </button>
);
