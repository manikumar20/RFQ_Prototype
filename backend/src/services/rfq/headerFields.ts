import {
  FIELD_LEVELS,
  listFieldCatalog,
} from "../../config/fieldCatalog.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import type { Rfq, RfqHeaderInput } from "../../types/rfq.js";
import { FIELD_DATA_TYPES } from "../../types/templates.js";
import { extraFieldText } from "./fieldEvidence.js";

/** RFQ header fields with a column of their own, by catalogue key. */
const COLUMN_FIELDS: Record<
  string,
  { label?: string; read: (rfq: Rfq) => string }
> = {
  rfq_number: { read: (rfq) => rfq.customerRfqNumber },
  pr_number: { read: (rfq) => rfq.docNumber },
  customer_name: { read: (rfq) => rfq.customer },
  company_name: { label: "Company", read: (rfq) => rfq.companyName },
  buyer_email: { read: (rfq) => rfq.buyerEmail },
  closing_datetime: {
    read: (rfq) => [rfq.closingDate, rfq.closingTime].filter(Boolean).join(" "),
  },
  delivery_date: { label: "Delivery Date", read: (rfq) => rfq.deliveryDate ?? "" },
  delivery_location: { read: (rfq) => rfq.deliveryLocation },
  delivery_address: {
    label: "Delivery Address",
    read: (rfq) => rfq.deliveryAddress,
  },
};

/** Email and form field names, by the catalogue key they are reviewed under. */
export const HEADER_KEY_BY_INPUT: Partial<Record<keyof RfqHeaderInput, string>> = {
  customerRfqNumber: "rfq_number",
  docNumber: "pr_number",
  customer: "customer_name",
  companyName: "company_name",
  buyerEmail: "buyer_email",
  closingDate: "closing_datetime",
  deliveryDate: "delivery_date",
  deliveryLocation: "delivery_location",
  deliveryAddress: "delivery_address",
};

export type HeaderField = { key: string; label: string; dataType: string };

const catalog = listFieldCatalog(FIELD_LEVELS.RFQ);
const catalogKeys = new Set(catalog.map((field) => field.key));

export const HEADER_FIELDS: HeaderField[] = [
  ...catalog.map(({ key, label, dataType }) => ({ key, label, dataType })),
  ...Object.entries(COLUMN_FIELDS)
    .filter(([key]) => !catalogKeys.has(key))
    .map(([key, field]) => ({
      key,
      label: field.label ?? key,
      dataType: key === "delivery_date" ? FIELD_DATA_TYPES.DATE : FIELD_DATA_TYPES.TEXT,
    })),
];

export const hasOwnColumn = (key: string) => key in COLUMN_FIELDS;

/** The value in use: the RFQ's own column first, then what documents said. */
export const headerValue = (rfq: Rfq, key: string): string =>
  (
    COLUMN_FIELDS[key]?.read(rfq).trim() || extraFieldText(rfq.headerFields[key])
  ).trim();

const badValue = (message: string) =>
  AppError(HTTP_STATUS.BAD_REQUEST, message, { code: "FIELD_VALUE_INVALID" });

const requireDate = (value: string) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw badValue("Write the date as YYYY-MM-DD.");
  }
  return value;
};

export const headerInputOf = (rfq: Rfq): RfqHeaderInput => ({
  customerRfqNumber: rfq.customerRfqNumber,
  customer: rfq.customer,
  companyName: rfq.companyName,
  deliveryAddress: rfq.deliveryAddress,
  receivedDate: rfq.receivedDate ?? "",
  closingDate: rfq.closingDate ?? "",
  closingTime: rfq.closingTime,
  deliveryDate: rfq.deliveryDate ?? "",
  docNumber: rfq.docNumber,
  buyerEmail: rfq.buyerEmail,
  deliveryLocation: rfq.deliveryLocation,
});

/** The header form with one reviewed field replaced; checks the new value. */
export const withHeaderValue = (
  rfq: Rfq,
  key: string,
  value: string,
): RfqHeaderInput => {
  const input = headerInputOf(rfq);
  switch (key) {
    case "rfq_number":
      return { ...input, customerRfqNumber: value };
    case "pr_number":
      return { ...input, docNumber: value };
    case "customer_name":
      return { ...input, customer: value };
    case "company_name":
      return { ...input, companyName: value };
    case "buyer_email":
      if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        throw badValue("Enter a valid email address.");
      }
      return { ...input, buyerEmail: value };
    case "closing_datetime": {
      const [date = "", time = ""] = value.split(/\s+/);
      if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        throw badValue("Write the closing date and time as YYYY-MM-DD HH:MM.");
      }
      return {
        ...input,
        closingDate: date ? requireDate(date) : "",
        closingTime: time,
      };
    }
    case "delivery_date":
      return { ...input, deliveryDate: value ? requireDate(value) : "" };
    case "delivery_location":
      return { ...input, deliveryLocation: value };
    case "delivery_address":
      return { ...input, deliveryAddress: value };
    default:
      throw new Error(`${key} has no column on the RFQ.`);
  }
};
