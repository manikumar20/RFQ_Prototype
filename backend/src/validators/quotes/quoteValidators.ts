import { z } from "zod";

const id = z.coerce.number().int().positive();
const text = z.string().trim().max(2000).default("");
const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Enter a three-letter currency code, such as USD.");
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Enter a valid date.");
const amount = z.number().nonnegative().max(1e13).nullable();

export const quoteParamsSchema = z.object({ id, quoteId: id });
export const addQuoteSchema = z.object({ enquiryId: z.number().int().positive() });

export const quoteSchema = z.object({
  currency: z.union([z.literal(""), currency]),
  validUntil: date.nullable(),
  deliveryTerms: text,
  paymentTerms: text,
  freight: amount,
  taxes: amount,
  exclusions: text,
  lines: z
    .array(
      z.object({
        lineItemId: z.number().int().positive(),
        unitPrice: z.number().positive("A price must be above zero. Leave it empty when it is missing.").max(1e13).nullable(),
        quantity: z.number().positive().max(1e13).nullable(),
        unit: z.string().trim().max(50),
        leadTimeDays: z.number().int().nonnegative().max(10_000).nullable(),
        deviation: text,
        compliant: z.boolean().nullable(),
      }),
    )
    .max(2000),
});

export const awardSchema = z.object({
  allocations: z
    .array(
      z.object({
        lineItemId: z.number().int().positive(),
        supplierId: z.number().int().positive(),
        reason: text,
      }),
    )
    .max(2000),
});

export const fxRateSchema = z.object({
  currency,
  rate: z.number().positive().max(1e9),
  rateDate: date.refine((value) => value <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), "The date is in the future."),
  source: z.string().trim().min(1, "Say where the rate comes from.").max(200),
});
