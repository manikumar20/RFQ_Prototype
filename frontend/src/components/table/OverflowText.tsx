import { useEffect, useRef, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { HOVER_CLOSE_DELAY_MS } from "@/constants/ui";
import { cn } from "@/lib/utils";

const useHoverOpen = () => {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<number | null>(null);
  const openNow = () => {
    if (closeRef.current) window.clearTimeout(closeRef.current);
    setOpen(true);
  };
  const closeSoon = () => {
    if (closeRef.current) window.clearTimeout(closeRef.current);
    closeRef.current = window.setTimeout(
      () => setOpen(false),
      HOVER_CLOSE_DELAY_MS,
    );
  };
  return { open, openNow, closeSoon };
};

const useOverflow = (text: string) => {
  const ref = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflow(el.scrollWidth > el.clientWidth + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);
  return { ref, overflow };
};

/** Single line with "…"; the full text shows in a hover popover only when cut off. */
export const OverflowCell = ({
  text,
  className,
}: {
  text: string;
  className?: string;
}) => {
  const { ref, overflow } = useOverflow(text);
  const { open, openNow, closeSoon } = useHoverOpen();
  return (
    <Popover
      open={overflow && open}
      onOpenChange={(next) => (next ? openNow() : closeSoon())}
    >
      <PopoverTrigger asChild>
        <span
          ref={ref}
          className={cn("block min-w-0 truncate", className)}
          onMouseEnter={() => {
            if (overflow) openNow();
          }}
          onMouseLeave={closeSoon}
        >
          {text}
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-w-sm break-words px-3 py-2 text-sm"
        onMouseEnter={openNow}
        onMouseLeave={closeSoon}
      >
        {text}
      </PopoverContent>
    </Popover>
  );
};

/** Comma list that shows every value in a hover popover when it is cut off. */
export const CommaListCell = ({
  items,
  emptyLabel,
  className,
}: {
  items: string[];
  emptyLabel: string;
  className?: string;
}) => {
  const text = items.join(", ");
  const { ref, overflow } = useOverflow(text);
  const { open, openNow, closeSoon } = useHoverOpen();
  const showList = items.length > 1;
  const showFull = !showList && overflow;
  if (items.length === 0) {
    return (
      <span className={cn("block truncate", className)}>{emptyLabel}</span>
    );
  }
  return (
    <Popover
      open={(showList || showFull) && open}
      onOpenChange={(next) => (next ? openNow() : closeSoon())}
    >
      <PopoverTrigger asChild>
        <span
          ref={ref}
          className={cn("block min-w-0 truncate", className)}
          onMouseEnter={() => {
            if (showList || showFull) openNow();
          }}
          onMouseLeave={closeSoon}
        >
          {text}
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={
          showList ? "w-72 p-1" : "max-w-sm break-words px-3 py-2 text-sm"
        }
        onMouseEnter={openNow}
        onMouseLeave={closeSoon}
      >
        {showList ? (
          <ul className="divide-y">
            {items.map((item, index) => (
              <li key={`${item}-${index}`} className="px-2 py-1.5 text-sm">
                {item}
              </li>
            ))}
          </ul>
        ) : (
          text
        )}
      </PopoverContent>
    </Popover>
  );
};
