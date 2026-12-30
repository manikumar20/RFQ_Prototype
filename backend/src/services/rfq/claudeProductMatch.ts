import type Anthropic from "@anthropic-ai/sdk";

import { z } from "zod";
import { env } from "../../config/env.js";
import type { ProductMatchCandidate } from "../../types/rfq.js";
import { callModel } from "../ai/callModel.js";

const picksSchema = z.object({
  picks: z.array(
    z.object({
      key: z.string(),
      productId: z.number().int().positive().nullable(),
      manufacturerId: z.number().int().positive().nullable(),
    }),
  ),
});

const TOOL_NAME = "pick_catalog_matches";
const PROMPT_VERSION = "2026-12-29.1";
const MAX_OUTPUT_TOKENS = 8_000;

const PICK_TOOL: Anthropic.Tool = {
  name: TOOL_NAME,
  description:
    "Pick an existing catalog product for each RFQ line option, or none.",
  strict: true,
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
  rfqId: number | null,
): Promise<ClaudeMatchPick[]> => {
  if (!env.anthropicApiKey || !requests.length) return [];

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
    const { data } = await callModel({
      purpose: "product_match",
      promptVersion: PROMPT_VERSION,
      model: env.anthropicModel,
      maxTokens: MAX_OUTPUT_TOKENS,
      effort: "low",
      system:
        "You match RFQ line items to existing catalog products only. Use a candidate productId and manufacturerId, or null if none fit. Never invent a product.",
      output: { tool: PICK_TOOL, schema: picksSchema },
      rfqId,
      content: [
        `Pick the best existing catalog product for each line option and call ${TOOL_NAME} once.`,
        "Only use ids from that option's candidates.",
        "If manufacturer + part number uniquely identify a candidate, pick it.",
        "If several candidates share a part number but different manufacturers, do not merge them — pick the maker that matches the line, or null.",
        "If nothing is a real match, return null ids.",
        JSON.stringify({ items: payload }),
      ].join(" "),
    });
    return data?.picks ?? [];
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(`AI product match failed: ${message}`);
    return [];
  }
};
