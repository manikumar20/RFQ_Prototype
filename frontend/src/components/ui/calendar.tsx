import {
  DayPicker,
  getDefaultClassNames,
  type DayPickerProps,
} from "react-day-picker";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

import "react-day-picker/style.css";

type CalendarProps = DayPickerProps & {
  buttonVariant?: "ghost" | "outline" | "default";
};

export const Calendar = ({
  className,
  classNames,
  showOutsideDays = true,
  buttonVariant = "ghost",
  ...props
}: CalendarProps) => {
  const defaults = getDefaultClassNames();

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn(
        "p-2 text-xs [--rdp-day-height:2rem] [--rdp-day-width:2rem] [--rdp-day_button-height:2rem] [--rdp-day_button-width:2rem] [--rdp-nav-height:1.75rem] [--rdp-nav_button-height:1.5rem] [--rdp-nav_button-width:1.5rem] [--rdp-weekday-padding:0.2rem_0] [--rdp-months-gap:0.5rem] [--rdp-accent-color:var(--primary)] [--rdp-accent-background-color:color-mix(in_oklab,var(--primary)_28%,transparent)] [--rdp-range_middle-background-color:color-mix(in_oklab,var(--primary)_28%,transparent)] [--rdp-range_middle-color:var(--foreground)] [--rdp-range_start-color:var(--primary-foreground)] [--rdp-range_end-color:var(--primary-foreground)] [--rdp-range_start-date-background-color:var(--primary)] [--rdp-range_end-date-background-color:var(--primary)] [--rdp-selected-border:2px_solid_transparent] [--rdp-today-color:var(--primary)]",
        className,
      )}
      classNames={{
        root: cn("w-fit", defaults.root),
        months: cn("relative flex flex-col gap-1", defaults.months),
        month: cn("flex w-full flex-col gap-1", defaults.month),
        month_caption: cn(
          "flex h-7 w-full items-center justify-center px-6",
          defaults.month_caption,
        ),
        caption_label: cn("text-xs font-medium", defaults.caption_label),
        nav: cn(
          "absolute inset-x-0 top-0 flex w-full items-center justify-between",
          defaults.nav,
        ),
        button_previous: cn(
          buttonVariants({ variant: buttonVariant }),
          "size-6 select-none p-0",
          defaults.button_previous,
        ),
        button_next: cn(
          buttonVariants({ variant: buttonVariant }),
          "size-6 select-none p-0",
          defaults.button_next,
        ),
        month_grid: cn("w-full border-collapse", defaults.month_grid),
        weekdays: cn("flex", defaults.weekdays),
        weekday: cn(
          "w-8 flex-1 text-[0.65rem] font-normal text-muted-foreground",
          defaults.weekday,
        ),
        week: cn("flex w-full", defaults.week),
        day: cn("relative size-8 p-0 text-center text-xs", defaults.day),
        day_button: cn(
          "size-8 p-0 text-xs font-normal hover:bg-primary/10",
          defaults.day_button,
        ),
        selected: defaults.selected,
        range_start: defaults.range_start,
        range_middle: defaults.range_middle,
        range_end: defaults.range_end,
        today: cn("font-medium", defaults.today),
        outside: cn("text-muted-foreground opacity-50", defaults.outside),
        disabled: cn("text-muted-foreground opacity-50", defaults.disabled),
        hidden: cn("invisible", defaults.hidden),
        ...classNames,
      }}
      {...props}
    />
  );
};
