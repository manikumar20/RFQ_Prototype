export const getInitials = (value: string) => {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return "?";
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  const second = parts[1] ?? first;
  return `${first[0] ?? ""}${second[0] ?? ""}`.toUpperCase();
};
