import { z } from "zod";
import { env } from "../../config/env.js";
import { callModel } from "../ai/callModel.js";

const PROMPT_VERSION = "2026-12-29.1";
/** Mostly for the model's thinking; the summary itself is a few sentences. */
const SUMMARY_MAX_TOKENS = 4_000;
const SUMMARY_MAX_CHARS = 4_000;
const REPLY_MAX_CHARS = 6000;

export const summarizeSupplierReply = async (input: {
  supplierName: string;
  subject: string;
  bodyText: string;
  rfqId: number;
}): Promise<string> => {
  if (!env.anthropicApiKey || !input.bodyText.trim()) return "";
  const { data } = await callModel({
    purpose: "reply_summary",
    promptVersion: PROMPT_VERSION,
    model: env.anthropicModel,
    maxTokens: SUMMARY_MAX_TOKENS,
    effort: "low",
    output: { schema: z.string().max(SUMMARY_MAX_CHARS) },
    rfqId: input.rfqId,
    content: [
      "Summarize this supplier reply to an RFQ enquiry in 2-4 sentences.",
      "Only use facts from the email. Do not invent prices, dates, or commitments.",
      `Supplier: ${input.supplierName}`,
      `Subject: ${input.subject}`,
      `Email:\n${input.bodyText.slice(0, REPLY_MAX_CHARS)}`,
    ].join("\n\n"),
  });
  return data ?? "";
};
