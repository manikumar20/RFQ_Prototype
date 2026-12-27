import { z } from "zod";
import {
  CUSTOM_FIELD_DATA_TYPES,
  CUSTOM_FIELD_LIMITS,
  FIELD_MATCH_ROLES,
  FIELD_REQUIRED_MODES,
  TEMPLATE_STATUSES,
} from "../../types/templates.js";

const TEMPLATE_NAME_MAX_CHARS = 120;
const TEMPLATE_DESCRIPTION_MAX_CHARS = 1000;

const customFieldSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Field name is required.")
    .max(CUSTOM_FIELD_LIMITS.LABEL_MAX_CHARS),
  dataType: z.enum(CUSTOM_FIELD_DATA_TYPES),
  description: z
    .string()
    .trim()
    .max(CUSTOM_FIELD_LIMITS.DESCRIPTION_MAX_CHARS)
    .default(""),
  matchRole: z
    .enum([
      FIELD_MATCH_ROLES.NONE,
      FIELD_MATCH_ROLES.CATEGORY,
      FIELD_MATCH_ROLES.MAKER,
      FIELD_MATCH_ROLES.PARENT_OEM,
      FIELD_MATCH_ROLES.DESCRIPTIVE,
    ])
    .default(FIELD_MATCH_ROLES.NONE),
});

export const templateIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const listTemplatesQuerySchema = z.object({
  includeInactive: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

export const templateFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Template name is required.")
    .max(TEMPLATE_NAME_MAX_CHARS),
  description: z
    .string()
    .trim()
    .max(TEMPLATE_DESCRIPTION_MAX_CHARS)
    .default(""),
  status: z
    .enum([TEMPLATE_STATUSES.ACTIVE, TEMPLATE_STATUSES.INACTIVE])
    .default(TEMPLATE_STATUSES.ACTIVE),
  fields: z
    .array(
      z.object({
        key: z.string().trim().min(1),
        required: z
          .enum([
            FIELD_REQUIRED_MODES.NO,
            FIELD_REQUIRED_MODES.ALWAYS,
            FIELD_REQUIRED_MODES.SPARES,
          ])
          .default(FIELD_REQUIRED_MODES.NO),
        showToSupplier: z.boolean().default(true),
        custom: customFieldSchema.optional(),
      }),
    )
    .default([]),
});

export const templatePrimarySchema = z.object({
  isPrimary: z.boolean(),
});

export const rfqTemplateSchema = z.object({
  templateId: z.number().int().positive("Select a template."),
  reextract: z.boolean().default(false),
});
