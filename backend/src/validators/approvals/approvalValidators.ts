import { z } from "zod";

const REASON_MAX_CHARS = 2000;
const id = z.coerce.number().int().positive();

export const approvalIdParamsSchema = z.object({ id });
export const policyKeyParamsSchema = z.object({ policyKey: z.string().min(1).max(100) });

export const listApprovalsQuerySchema = z.object({
  view: z.enum(["waiting", "requested", "decided"]).default("waiting"),
});

export const decisionSchema = z
  .object({
    decision: z.enum(["APPROVED", "REJECTED"]),
    reason: z.string().trim().max(REASON_MAX_CHARS).default(""),
  })
  .refine((value) => value.decision === "APPROVED" || value.reason, "Give a reason for rejecting.");

const amount = z.number().nonnegative().max(1e15).nullable().default(null);

export const policySchema = z
  .object({
    policyKey: z.string().min(1).max(100).optional(),
    scope: z.enum(["SHORTLIST", "ENQUIRY", "AWARD", "EXCEPTION"]),
    category: z.string().trim().max(200).default(""),
    minValue: amount,
    maxValue: amount,
    currency: z.string().trim().toUpperCase().max(3).default(""),
    approverRole: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().default(null),
    approverUserId: z.number().int().positive().nullable().default(null),
  })
  .refine(
    (rule) => (rule.approverRole === null) !== (rule.approverUserId === null),
    "Choose either a role or a person as approver.",
  )
  .refine(
    (rule) => (rule.minValue === null && rule.maxValue === null) || rule.currency.length === 3,
    "A value band needs a currency, such as USD.",
  )
  .refine(
    (rule) => rule.minValue === null || rule.maxValue === null || rule.maxValue > rule.minValue,
    "The upper value must be above the lower one.",
  )
  // No price exists yet at these stages, so such a rule would never apply.
  .refine(
    (rule) => rule.scope === "AWARD" || (rule.minValue === null && rule.maxValue === null),
    "Value bands work only for awards. No price is known before that.",
  );
