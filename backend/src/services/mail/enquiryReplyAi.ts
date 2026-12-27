import { createClaudeClient } from "../external/claudeClient.js";
import { env } from "../../config/env.js";

const SUMMARY_MAX_TOKENS = 400;
const REPLY_MAX_CHARS = 6000;

export const summarizeSupplierReply = async (input: {
  supplierName: string;
  subject: string;
  bodyText: string;
}): Promise<string> => {
  if (!env.anthropicApiKey || !input.bodyText.trim()) return "";
  const client = createClaudeClient();
  const response = await client.messages.create({
    model: env.anthropicModel,
    max_tokens: SUMMARY_MAX_TOKENS,
    messages: [
      {
        role: "user",
        content: [
          "Summarize this supplier reply to an RFQ enquiry in 2-4 sentences.",
          "Only use facts from the email. Do not invent prices, dates, or commitments.",
          `Supplier: ${input.supplierName}`,
          `Subject: ${input.subject}`,
          `Email:\n${input.bodyText.slice(0, REPLY_MAX_CHARS)}`,
        ].join("\n\n"),
      },
    ],
  });
  const block = response.content.find((part) => part.type === "text");
  return block && block.type === "text" ? block.text.trim() : "";
};
