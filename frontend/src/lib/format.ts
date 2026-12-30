export const dash = (value: string | number | null | undefined) =>
  value === null || value === undefined || value === "" ? "—" : String(value);

export const formatTokenUsage = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : value.toLocaleString();

export const formatTokenCost = (value: number | null | undefined) => {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
};

export const displayValue = (value: string) => value.trim() || "—";

/** Null is "not stated", never zero. */
export const money = (value: number | null) =>
  value === null
    ? "—"
    : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const yesNo = (value: boolean) => (value ? "Yes" : "No");
