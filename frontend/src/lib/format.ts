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

export const yesNo = (value: boolean) => (value ? "Yes" : "No");
