import { useState } from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { parseIsoDate, toIsoDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { DateRange } from "react-day-picker";

type DatePickerProps = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disableFuture?: boolean;
};

const startOfToday = () => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
};

export const DatePicker = ({
  id,
  value,
  onChange,
  placeholder = "Pick a date",
  className,
  disableFuture = false,
}: DatePickerProps) => {
  const [open, setOpen] = useState(false);
  const selected = parseIsoDate(value);
  const today = disableFuture ? startOfToday() : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          className={cn(
            "w-full justify-start text-left font-normal",
            !selected && "text-muted-foreground",
            className,
          )}
        >
          <CalendarIcon />
          {selected ? format(selected, "PPP") : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start">
        <Calendar
          mode="single"
          selected={selected}
          disabled={today ? { after: today } : undefined}
          endMonth={today}
          onSelect={(date) => {
            onChange(date ? toIsoDate(date) : "");
            setOpen(false);
          }}
          defaultMonth={selected}
        />
        {value ? (
          <button
            type="button"
            className="mt-1 w-full px-2 pb-1 text-left text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
          >
            Clear
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
};

export type DateRangeValue = {
  from: string;
  to: string;
};

type DateRangePickerProps = {
  id?: string;
  from: string;
  to: string;
  onChange: (range: DateRangeValue) => void;
  placeholder?: string;
  className?: string;
};

const rangeLabel = (from: string, to: string, placeholder: string) => {
  const start = parseIsoDate(from);
  if (!start) return placeholder;
  const end = parseIsoDate(to);
  if (!end || from === to) return format(start, "MMM d");
  return `${format(start, "MMM d")} – ${format(end, "MMM d")}`;
};

export const DateRangePicker = ({
  id,
  from,
  to,
  onChange,
  placeholder = "Date",
  className,
}: DateRangePickerProps) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  const hasValue = Boolean(from);

  const applyRange = (range: DateRange | undefined) => {
    if (!range?.from || !range.to) return;
    onChange({
      from: toIsoDate(range.from),
      to: toIsoDate(range.to),
    });
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        setDraft({
          from: parseIsoDate(from),
          to: parseIsoDate(to),
        });
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          aria-label="Date"
          className={cn(
            "w-full justify-start truncate px-3 text-left font-normal",
            !hasValue && "text-muted-foreground",
            className,
          )}
        >
          <CalendarIcon />
          {rangeLabel(from, to, placeholder)}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-3">
        <p className="mb-2 px-1 text-xs text-muted-foreground">
          Select a start date, then an end date.
        </p>
        <Calendar
          mode="range"
          selected={draft}
          onSelect={(_range, triggerDate) => {
            if (!triggerDate) return;

            const pickingEnd = Boolean(draft?.from && !draft.to);
            if (!pickingEnd) {
              setDraft({ from: triggerDate, to: undefined });
              return;
            }

            const start = draft?.from;
            if (!start) return;

            const startIso = toIsoDate(start);
            const endIso = toIsoDate(triggerDate);
            const next =
              endIso < startIso
                ? { from: triggerDate, to: start }
                : { from: start, to: triggerDate };
            setDraft(next);
            applyRange(next);
            setOpen(false);
          }}
          defaultMonth={parseIsoDate(from)}
        />
        {hasValue ? (
          <button
            type="button"
            className="mt-1 w-full px-2 pb-1 text-left text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              setDraft(undefined);
              onChange({ from: "", to: "" });
              setOpen(false);
            }}
          >
            Clear
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
};
