import type Anthropic from "@anthropic-ai/sdk";
import { createClaudeClient } from "../external/claudeClient.js";
import { z } from "zod";
import { env } from "../../config/env.js";
import type { ProductMatchCandidate } from "../../types/rfq.js";
import {
  CLAUDE_MAX_RETRIES,
  CLAUDE_TIMEOUT_MS,
  withClaudeSlot,
} from "./claudeLimiter.js";

const pickSchema = z.object({
  key: z.string(),
  productId: z.number().int().positive().nullable(),
  manufacturerId: z.number().int().positive().nullable(),
});

const TOOL_NAME = "pick_catalog_matches";
const MAX_OUTPUT_TOKENS = 4_000;

const PICK_TOOL: Anthropic.Tool = {
  name: TOOL_NAME,
  description:
    "Pick an existing catalog product for each RFQ line option, or none.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      picks: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            key: { type: "string" },
            productId: { type: ["integer", "null"] },
            manufacturerId: { type: ["integer", "null"] },
          },
          required: ["key", "productId", "manufacturerId"],
        },
      },
    },
    required: ["picks"],
  },
};

export type ClaudeMatchRequest = {
  key: string;
  customerItemNumber: string;
  description: string;
  productName: string;
  manufacturer: string;
  partNumber: string;
  /** Template fields that help tell candidates apart (class, specs, model...). */
  details?: string;
  candidates: ProductMatchCandidate[];
};

export type ClaudeMatchPick = {
  key: string;
  productId: number | null;
  manufacturerId: number | null;
};

export const pickCatalogMatchesWithClaude = async (
  requests: ClaudeMatchRequest[],
): Promise<ClaudeMatchPick[]> => {
  if (!env.anthropicApiKey || !requests.length) return [];

  const client = createClaudeClient({ timeout: CLAUDE_TIMEOUT_MS,
    maxRetries: CLAUDE_MAX_RETRIES,
  });

  const payload = requests.map((request) => ({
    key: request.key,
    customerItemNumber: request.customerItemNumber,
    description: request.description,
    productName: request.productName,
    manufacturer: request.manufacturer,
    partNumber: request.partNumber,
    ...(request.details ? { details: request.details } : {}),
    candidates: request.candidates.map((candidate) => ({
      productId: candidate.productId,
      manufacturerId: candidate.manufacturerId,
      productName: candidate.productName,
      manufacturerName: candidate.manufacturerName,
      partNumber: candidate.partNumber,
    })),
  }));

  try {
    const response = await withClaudeSlot(() => client.messages.create({
      model: env.anthropicModel,
      max_tokens: MAX_OUTPUT_TOKENS,
      temperature: 0,
      system:
        "You match RFQ line items to existing catalog products only. Use a candidate productId and manufacturerId, or null if none fit. Never invent a product.",
      tools: [PICK_TOOL],
      tool_choice: { type: "tool", name: TOOL_NAME },
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: [
                "Pick the best existing catalog product for each line option.",
                "Only use ids from that option's candidates.",
                "If manufacturer + part number uniquely identify a candidate, pick it.",
                "If several candidates share a part number but different manufacturers, do not merge them — pick the maker that matches the line, or null.",
                "If nothing is a real match, return null ids.",
                JSON.stringify({ items: payload }),
              ].join(" "),
            },
          ],
        },
      ],
    }));

    const toolBlock = response.content.find(
      (block) =>
        block.type === "tool_use" && block.name === TOOL_NAME,
    );
    if (!toolBlock || toolBlock.type !== "tool_use") return [];

    const picks = Array.isArray((toolBlock.input as { picks?: unknown }).picks)
      ? (toolBlock.input as { picks: unknown[] }).picks
      : [];

    return picks.flatMap((row) => {
      const parsed = pickSchema.safeParse(row);
      if (!parsed.success) return [];
      return [parsed.data];
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(`AI product match failed: ${message}`);
    return [];
  }
};
