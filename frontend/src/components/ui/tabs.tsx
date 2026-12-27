import { useRef, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { HOVER_CLOSE_DELAY_MS } from "@/constants/ui";
import { cn } from "@/lib/utils";

type TabItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  info?: string;
};

type TabsProps = {
  value: string;
  items: TabItem[];
  onChange: (id: string) => void;
};

export const Tabs = ({ value, items, onChange }: TabsProps) => {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const hoverCloseRef = useRef<number | null>(null);

  const openHover = (id: string) => {
    if (hoverCloseRef.current) window.clearTimeout(hoverCloseRef.current);
    setHoverId(id);
  };
  const closeHover = () => {
    if (hoverCloseRef.current) window.clearTimeout(hoverCloseRef.current);
    hoverCloseRef.current = window.setTimeout(
      () => setHoverId(null),
      HOVER_CLOSE_DELAY_MS,
    );
  };

  return (
    <div
      className="flex flex-wrap items-end gap-x-px border-b border-primary"
      role="tablist"
    >
      {items.map((item) => {
        const selected = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className={cn(
              "inline-flex min-w-28 items-center justify-center gap-1.5 rounded-t-lg border border-b-0 px-4 py-2 text-sm font-medium tracking-wide transition-colors [&_svg]:size-4 [&_svg]:shrink-0",
              selected
                ? "relative z-10 border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-foreground hover:bg-muted/50 hover:text-primary",
            )}
            onClick={() => onChange(item.id)}
          >
            {item.icon}
            {item.label}
            {item.info ? (
              <Popover
                open={hoverId === item.id}
                onOpenChange={(next) =>
                  next ? openHover(item.id) : closeHover()
                }
              >
                <PopoverTrigger asChild>
                  <span
                    className="inline-flex"
                    aria-label={`${item.label} info`}
                    onMouseEnter={() => openHover(item.id)}
                    onMouseLeave={closeHover}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Info className="!size-3 opacity-70" />
                  </span>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="max-w-xs px-3 py-2 text-sm font-normal tracking-normal"
                  onMouseEnter={() => openHover(item.id)}
                  onMouseLeave={closeHover}
                >
                  {item.info}
                </PopoverContent>
              </Popover>
            ) : null}
          </button>
        );
      })}
    </div>
  );
};
