import { z } from "zod";
import { MAX_PAGE_SIZE } from "../../db/_shared/paging.js";
import {
  MASTER_STATUSES,
  SUPPLIER_APPROVAL_STATUSES,
  SUPPLIER_TYPES,
} from "../../types/masters.js";

const CATEGORY_MAX_CHARS = 60;

const statusSchema = z.enum([MASTER_STATUSES.ACTIVE, MASTER_STATUSES.INACTIVE]);

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
  q: z.string().trim().optional(),
  country: z.string().trim().optional(),
  status: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    statusSchema.optional(),
  ),
});

export const manufacturerIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const productIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const supplierIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const manufacturerFormSchema = z.object({
  name: z.string().trim().min(1, "Manufacturer name is required."),
  country: z.string().trim().default(""),
  canSellDirectly: z.boolean().default(false),
  notes: z.string().default(""),
  status: statusSchema.default(MASTER_STATUSES.ACTIVE),
  parentId: z.number().int().positive().nullable().optional(),
});

export const productFormSchema = z.object({
  partDescription: z.string().default(""),
  category: z.string().trim().default(""),
  model: z.string().trim().default(""),
  technicalSpecification: z.string().default(""),
  status: statusSchema.default(MASTER_STATUSES.ACTIVE),
  manufacturers: z
    .array(
      z.object({
        manufacturerId: z.number().int().positive("Manufacturer is required."),
        partNumber: z.string().trim().min(1, "Part number is required."),
      }),
    )
    .min(1, "Add at least one manufacturer."),
  supplierIds: z.array(z.number().int().positive()).default([]),
});

const TEXT_MAX_CHARS = 200;
const CSV_MAX_CHARS = 1_000_000;

const isCalendarDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // An impossible day such as 30 February rolls over to another date.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

const optionalDate = (label: string) =>
  z
    .string()
    .trim()
    .nullable()
    .default("")
    .refine(
      (value) => !value || isCalendarDate(value),
      `${label} must be a date written as YYYY-MM-DD.`,
    )
    .transform((value) => value || null);

const optionalText = z.string().trim().max(TEXT_MAX_CHARS).default("");

export const certificateSchema = z
  .object({
    type: z
      .string({ required_error: "Certificate type is required." })
      .trim()
      .min(1, "Certificate type is required.")
      .max(TEXT_MAX_CHARS),
    number: optionalText,
    issuer: optionalText,
    validFrom: optionalDate("Valid from"),
    expiryDate: optionalDate("Expiry date"),
  })
  .refine(
    ({ validFrom, expiryDate }) =>
      !validFrom || !expiryDate || expiryDate >= validFrom,
    "Expiry date cannot be before the valid-from date.",
  );

export const certificateParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  certificateId: z.coerce.number().int().positive(),
});

export const certificateImportSchema = z.object({
  csv: z
    .string()
    .min(1, "The file is empty.")
    .max(CSV_MAX_CHARS, "The file is too large."),
});

export const restrictionsSchema = z.object({
  restrictions: z
    .array(
      z.object({
        type: z.enum(["CATEGORY", "REGION"]),
        value: z
          .string()
          .trim()
          .min(1, "Enter the category or region.")
          .max(TEXT_MAX_CHARS),
        reason: z.string().trim().max(1000).default(""),
      }),
    )
    .refine(
      (rows) =>
        new Set(rows.map((row) => `${row.type}:${row.value.toUpperCase()}`))
          .size === rows.length,
      "The same restriction is listed twice.",
    ),
});

export const supplierFormSchema = z.object({
  approvalStatus: z
    .enum([
      SUPPLIER_APPROVAL_STATUSES.APPROVED,
      SUPPLIER_APPROVAL_STATUSES.PROVISIONAL,
      SUPPLIER_APPROVAL_STATUSES.BLOCKED,
    ])
    .optional(),
  name: z.string().trim().min(1, "Supplier name is required."),
  supplierType: z.enum([SUPPLIER_TYPES.LOCAL, SUPPLIER_TYPES.GLOBAL], {
    required_error: "Supplier type is required.",
  }),
  country: z.string().trim().default(""),
  region: z.string().trim().default(""),
  isManufacturer: z.boolean().default(false),
  manufacturerId: z.number().int().positive().nullable().optional(),
  website: z.string().trim().default(""),
  email: z
    .string()
    .trim()
    .default("")
    .refine(
      (value) => value === "" || value.includes("@"),
      "Please enter a valid email address.",
    ),
  status: statusSchema.default(MASTER_STATUSES.ACTIVE),
});

export const rfqDocumentParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  documentId: z.coerce.number().int().positive(),
});

export const supplierCapabilitiesSchema = z.object({
  manufacturers: z
    .array(
      z.object({
        manufacturerId: z.number().int().positive(),
        sparesAuthorized: z.boolean().default(false),
      }),
    )
    .default([]),
  categories: z
    .array(z.string().trim().min(1).max(CATEGORY_MAX_CHARS))
    .default([]),
});
