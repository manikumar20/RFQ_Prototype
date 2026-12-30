import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { env } from "../../config/env.js";
import { FIELD_LEVELS, listFieldCatalog } from "../../config/fieldCatalog.js";
import type { ExtraFieldValue } from "../../types/templates.js";
import { cleanExtraFieldValue, isFilled } from "../templates/extraFieldValues.js";
import type { FieldSource } from "../../types/evidence.js";
import { callModel } from "../ai/callModel.js";
import { readDocumentLines, taggedText, type DocumentLine } from "./documentLines.js";
import { splitPdfParts } from "./documentText.js";
import {
  extraFieldText,
  parseSources,
  resolveSource,
  SOURCES_PROMPT,
  sourcesSchema,
} from "./fieldEvidence.js";
import type { ExtractionTokenUsage } from "./extractionTokens.js";

/**
 * RFQ-level fields (RFQ number, closing date, buyer, Incoterm...) come from
 * the first part of each document, read once with a small, cheap model.
 */

const HEAD_CHARS = 20_000;
const SCAN_PAGES = 3;
const TOOL_NAME = "save_rfq_header";
const PROMPT_VERSION = "2026-12-29.1";
const MAX_OUTPUT_TOKENS = 8_000;

export type HeaderExtraction = {
  fields: Record<string, ExtraFieldValue>;
  sources: FieldSource[];
  usage: ExtractionTokenUsage;
};

const documentBlock = async (
  filePath: string,
  originalName: string,
): Promise<{ block: Anthropic.ContentBlockParam; lines: DocumentLine[] } | null> => {
  const { ext, buffer, lines } = await readDocumentLines(filePath, originalName);
  if (lines.length) {
    return { block: textBlock(originalName, taggedText(lines)), lines };
  }
  if (ext !== ".pdf") return null;
  const [firstPages] = await splitPdfParts(buffer, SCAN_PAGES);
  if (!firstPages) return null;
  return {
    lines,
    block: {
      type: "document",
      title: originalName,
      source: {
        type: "base64",
        media_type: "application/pdf",
        data: firstPages.buffer.toString("base64"),
      },
    },
  };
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
  rfqId: number | null = null,
): Promise<HeaderExtraction> => {
  const model = env.headerExtractionModel;
  const empty: HeaderExtraction = {
    fields: {},
    sources: [],
    usage: { inputTokens: 0, outputTokens: 0, model, costUsd: 0 },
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
      properties: {
        ...Object.fromEntries(
          catalog.map((field) => [
            field.key,
            { type: "string", description: field.description || field.label },
          ]),
        ),
        sources: sourcesSchema(catalog.map((field) => field.key)),
      },
      required: [...catalog.map((field) => field.key), "sources"],
    },
  };
  const schema = z
    .object({ sources: z.array(z.string()) })
    .catchall(z.string());

  const { data, usage } = await callModel({
    purpose: "rfq_header",
    promptVersion: PROMPT_VERSION,
    model,
    maxTokens: MAX_OUTPUT_TOKENS,
    effort: "low",
    output: { tool, schema },
    rfqId,
    content: [
      document.block,
      {
        type: "text",
        text: [
          `File name: "${originalName}".`,
          `Read the RFQ header of this customer document and call ${TOOL_NAME} once.`,
          "Use an empty string for any field the document does not show. Never guess.",
          "Fields the bidder must fill in (blank boxes, questionnaire answers) are not values.",
          "Our own company appears as the supplier or vendor on some forms; it is never the customer.",
          SOURCES_PROMPT,
        ].join(" "),
      },
    ],
  });
  if (!data) return { ...empty, usage };

  const refs = new Map(
    parseSources(data.sources).map((source) => [source.key, source]),
  );
  const fields: Record<string, ExtraFieldValue> = {};
  const sources: FieldSource[] = [];
  catalog.forEach((field) => {
    const value = cleanExtraFieldValue(field, data[field.key]);
    if (!isFilled(value)) return;
    fields[field.key] = value;
    sources.push(
      resolveSource(
        refs.get(field.key),
        field.key,
        extraFieldText(value),
        document.lines,
      ),
    );
  });
  return { fields, sources, usage };
};
