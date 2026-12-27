import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { COUNTRIES } from "@/constants/countries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type CountrySelectProps = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  clearLabel?: string;
};

export const CountrySelect = ({
  id,
  value,
  onChange,
  placeholder = "Select country",
  allowClear = false,
  clearLabel = "All countries",
}: CountrySelectProps) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const options = useMemo(() => {
    const extra = value && !COUNTRIES.includes(value) ? [value] : [];
    const all = extra.concat(COUNTRIES);
    const term = query.trim().toLowerCase();
    if (!term) return all;
    return all.filter((country) => country.toLowerCase().includes(term));
  }, [query, value]);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn(
            "h-10 w-full justify-between font-normal",
            value ? "" : "text-muted-foreground",
          )}
        >
          <span className="truncate">{value || placeholder}</span>
          <ChevronDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] p-1"
      >
        <Input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search country"
          className="mb-1 h-9"
        />
        <div className="max-h-60 overflow-auto">
          {options.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">
              No country found.
            </p>
          ) : (
            <>
              {allowClear ? (
                <button
                  type="button"
                  className={cn(
                    "flex w-full rounded-sm px-2 py-2 text-left text-sm text-muted-foreground hover:bg-accent",
                    value ? "" : "bg-accent",
                  )}
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  {clearLabel}
                </button>
              ) : null}
              {options.map((country) => (
                <button
                  key={country}
                  type="button"
                  className={cn(
                    "flex w-full rounded-sm px-2 py-2 text-left text-sm hover:bg-accent",
                    country === value ? "bg-accent" : "",
                  )}
                  onClick={() => {
                    onChange(country);
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  {country}
                </button>
              ))}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
