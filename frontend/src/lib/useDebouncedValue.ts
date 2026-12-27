import { useEffect, useState } from "react";
import { SEARCH_DEBOUNCE_MS } from "@/constants/ui";

export const useDebouncedValue = (
  value: string,
  delayMs = SEARCH_DEBOUNCE_MS,
) => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value.trim()), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
};
