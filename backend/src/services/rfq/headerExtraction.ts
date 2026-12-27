import fs from "node:fs/promises";
import type Anthropic from "@anthropic-ai/sdk";
import { createClaudeClient } from "../external/claudeClient.js";
import { env } from "../../config/env.js";
import { FIELD_LEVELS, listFieldCatalog } from "../../config/fieldCatalog.js";
import type { ExtraFieldValue } from "../../types/templates.js";
import { cleanExtraFieldValue, isFilled } from "../templates/extraFieldValues.js";
import {
  CLAUDE_MAX_RETRIES,
  CLAUDE_TIMEOUT_MS,
  withClaudeSlot,
} from "./claudeLimiter.js";
import {
  officePlainText,
  pdfRowText,
  splitPdfParts,
  textIsUsable,
} from "./documentText.js";
import type { ExtractionTokenUsage } from "./extractionTokens.js";

/**
 * RFQ-level fields (RFQ number, closing date, buyer, Incoterm...) come from
 * the first part of each document, read once with a small, cheap model.
 */

const HEAD_CHARS = 20_000;
const SCAN_PAGES = 3;
const TOOL_NAME = "save_rfq_header";
const MAX_OUTPUT_TOKENS = 4_000;

export type HeaderExtraction = {
  fields: Record<string, ExtraFieldValue>;
  usage: ExtractionTokenUsage;
};

const extensionOf = (fileName: string) => {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot).toLowerCase();
};

const documentBlock = async (
  filePath: string,
  originalName: string,
): Promise<Anthropic.ContentBlockParam | null> => {
  const buffer = await fs.readFile(filePath);
  const ext = extensionOf(originalName) || extensionOf(filePath);
  if (ext === ".pdf") {
    const { text } = await pdfRowText(buffer);
    if (textIsUsable(text)) {
      return textBlock(originalName, text);
    }
    const [firstPages] = await splitPdfParts(buffer, SCAN_PAGES);
    if (!firstPages) return null;
    return {
      type: "document",
      title: originalName,
      source: {
        type: "base64",
        media_type: "application/pdf",
        data: firstPages.toString("base64"),
      },
    };
  }
  const text =
    ext === ".txt" ? buffer.toString("utf8") : await officePlainText(buffer, ext);
  return text.trim() ? textBlock(originalName, text) : null;
};

const textBlock = (
  title: string,
  text: string,
): Anthropic.ContentBlockParam => ({
  type: "document",
  title,
  source: {
    type: "text",
    media_type: "text/plain",
    data: text.slice(0, HEAD_CHARS),
  },
});

export const extractRfqHeaderFields = async (
  filePath: string,
  originalName: string,
): Promise<HeaderExtraction> => {
  const model = env.headerExtractionModel;
  const empty: HeaderExtraction = {
    fields: {},
    usage: { inputTokens: 0, outputTokens: 0, model },
  };
  if (!env.anthropicApiKey) return empty;

  const catalog = listFieldCatalog(FIELD_LEVELS.RFQ);
  const document = await documentBlock(filePath, originalName);
  if (!catalog.length || !document) return empty;

  const tool: Anthropic.Tool = {
    name: TOOL_NAME,
    description: "Save the RFQ-level header fields read from the document.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(
        catalog.map((field) => [
          field.key,
          { type: "string", description: field.description || field.label },
        ]),
      ),
      required: catalog.map((field) => field.key),
    },
  };

  const client = createClaudeClient({ timeout: CLAUDE_TIMEOUT_MS,
    maxRetries: CLAUDE_MAX_RETRIES,
  });
  const response = await withClaudeSlot(() =>
    client.messages.create({
      model,
      max_tokens: MAX_OUTPUT_TOKENS,
      output_config: { effort: "low" },
      tools: [tool],
      tool_choice: { type: "auto" },
      messages: [
        {
          role: "user",
          content: [
            document,
            {
              type: "text",
              text: [
                `File name: "${originalName}".`,
                `Read the RFQ header of this customer document and call ${TOOL_NAME} once.`,
                "Use an empty string for any field the document does not show. Never guess.",
                "Fields the bidder must fill in (blank boxes, questionnaire answers) are not values.",
                "Our own company appears as the supplier or vendor on some forms; it is never the customer.",
              ].join(" "),
            },
          ],
        },
      ],
    }),
  );

  const usage: ExtractionTokenUsage = {
    inputTokens: response.usage.input_tokens ?? 0,
    outputTokens: response.usage.output_tokens ?? 0,
    model,
  };
  const call = response.content.find(
    (block) => block.type === "tool_use" && block.name === TOOL_NAME,
  );
  if (!call || call.type !== "tool_use") return { fields: {}, usage };

  const raw = (call.input ?? {}) as Record<string, unknown>;
  const fields: Record<string, ExtraFieldValue> = {};
  catalog.forEach((field) => {
    const value = cleanExtraFieldValue(field, raw[field.key]);
    if (isFilled(value)) fields[field.key] = value;
  });
  return { fields, usage };
};
