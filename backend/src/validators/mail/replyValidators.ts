import { z } from "zod";

const id = z.coerce.number().int().positive();

export const replyIdParamsSchema = z.object({ id });
export const linkReplySchema = z.object({ enquiryId: z.number().int().positive() });
export const dismissReplySchema = z.object({
  reason: z.string().trim().min(1, "Give a reason.").max(1000),
});
