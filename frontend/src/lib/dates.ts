import { RFQ_SOURCES } from "@/constants/rfq";

export const toDateInputValue = (value: string | null | undefined) => {
  if (!value) return "";
  return value.slice(0, 10);
};

export const parseIsoDate = (value: string) => {
  if (!value) return undefined;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return undefined;
  }
  return new Date(year, month - 1, day);
};

export const toIsoDate = (date: Date) => {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const emptyToNull = (value: string) => {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const formatClock = (date: Date) => {
  const hour = date.getHours();
  const hour12 = hour % 12 || 12;
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const period = hour >= 12 ? "pm" : "am";
  return `${String(hour12).padStart(2, "0")}:${minutes} ${period}`;
};

const formatDateTime = (date: Date) => {
  const day = date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return `${day}, ${formatClock(date)}`;
};

export const toDateTimeDisplay = (value: string | null | undefined) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatDateTime(date);
};

export const toReceivedDisplay = (rfq: {
  source: string;
  emailReceivedAt: string | null;
  createdAt: string;
}) =>
  toDateTimeDisplay(
    (rfq.source === RFQ_SOURCES.EMAIL && rfq.emailReceivedAt) || rfq.createdAt,
  );
