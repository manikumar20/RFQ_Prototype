import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import type Anthropic from "@anthropic-ai/sdk";
import { createClaudeClient } from "../external/claudeClient.js";
import { FIELD_LEVELS, listFieldCatalog } from "../../config/fieldCatalog.js";
import { env } from "../../config/env.js";
import {
  CUSTOM_FIELD_DATA_TYPES,
  CUSTOM_FIELD_LIMITS,
  CUSTOM_FIELD_PREFIX,
  FIELD_DATA_TYPES,
  FIELD_MATCH_ROLES,
  type CustomMatchRole,
  type FieldDataType,
} from "../../types/templates.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { CLAUDE_MAX_RETRIES, withClaudeSlot } from "../rfq/claudeLimiter.js";
import {
  officePlainText,
  pdfRowText,
  splitPdfParts,
  textIsUsable,
} from "../rfq/documentText.js";
import {
  tokenCostUsd,
  type ExtractionTokenUsage,
} from "../rfq/extractionTokens.js";

/**
 * Reads one sample RFQ document and suggests template fields: catalogue
 * fields the document shows, plus line-item data the catalogue lacks.
 * Nothing is saved; the admin picks what to keep on the template form.
 */

/** Every buy line has the same fields, so the header and ~5 lines are enough. */
const SAMPLE_CHARS = 12_000;
/** Text PDFs: pages searched for the item table. Scans: pages sent as images. */
const TEXT_PAGES = 25;
const SCAN_PAGES = 3;
const MAX_SUGGESTIONS = 10;
/** Parallel runs per upload; a field must appear in most of them. */
const SUGGESTION_RUNS = 3;
const TOOL_NAME = "save_field_suggestions";
const CLAUDE_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_TOKENS = 3_000;
const SAMPLE_VALUE_MAX_CHARS = 200;
const KEY_SLUG_MAX_CHARS = 50;

/** Where a suggested field is printed; only EACH_LINE becomes a line field. */
const PRINTED_ON = {
  EACH_LINE: "EACH_LINE",
  ONCE_PER_DOCUMENT: "ONCE_PER_DOCUMENT",
} as const;

const IMAGE_MEDIA: Record<string, "image/jpeg" | "image/png" | "image/webp"> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export type MatchedFieldSuggestion = {
  key: string;
  label: string;
  /** The column or label as printed in the document. */
  printedLabel: string;
  sampleValue: string;
  /** Always-included fields are reported too, but never need ticking. */
  isDefault: boolean;
};

export type NewFieldSuggestion = {
  key: string;
  label: string;
  dataType: FieldDataType;
  description: string;
  matchRole: CustomMatchRole;
  sampleValue: string;
  /** False for customer-internal values; the admin can still change it. */
  showToSupplier: boolean;
};

export type FieldSuggestions = {
  matched: MatchedFieldSuggestion[];
  suggested: NewFieldSuggestion[];
  usage: ExtractionTokenUsage & { costUsd: number };
};

const extensionOf = (fileName: string) => {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot).toLowerCase();
};

const SHEET_HEAD_CHARS = 1_500;
const CHUNK_CHARS = 1_500;

const ITEM_WORDS =
  /\b(qty|quantity|uom|unit|units|item|items|sr\.?\s?no|s\/n|description|material|part\s?no|mpn|pcs|nos|each|ea|sets?|meters?|sq\/?\s?meter)\b/gi;
const NUMBERED_ROW = /^\s*\d+(\.\d+)*[.)]?\s+\S/gm;
const CONTENTS_LINE = /\.{5,}/;

/** How much a chunk looks like buy lines; contents pages score nothing. */
const itemScore = (chunk: string) => {
  const body = chunk
    .split("\n")
    .filter((line) => !CONTENTS_LINE.test(line))
    .join("\n");
  return (
    (body.match(ITEM_WORDS)?.length ?? 0) +
    (body.match(NUMBERED_ROW)?.length ?? 0)
  );
};

const chunksOf = (text: string) => {
  const chunks: string[] = [];
  let current = "";
  text.split("\n").forEach((line) => {
    if (current && current.length + line.length > CHUNK_CHARS) {
      chunks.push(current);
      current = "";
    }
    current += `${line}\n`;
  });
  if (current) chunks.push(current);
  return chunks;
};

/**
 * Long documents (scopes of work, specs) often hold the item table deep
 * inside. Keep the opening chunk for context, then the chunks that look
 * most like buy lines, in document order.
 */
const itemFocusedText = (text: string) => {
  if (text.length <= SAMPLE_CHARS) return text;
  const chunks = chunksOf(text);
  const picked = new Set([0]);
  let used = chunks[0]?.length ?? 0;
  [...chunks.keys()]
    .slice(1)
    .sort((a, b) => itemScore(chunks[b] ?? "") - itemScore(chunks[a] ?? ""))
    .forEach((index) => {
      const size = chunks[index]?.length ?? 0;
      if (used + size > SAMPLE_CHARS) return;
      picked.add(index);
      used += size;
    });
  return [...picked]
    .sort((a, b) => a - b)
    .map((index, position, list) =>
      position > 0 && index !== (list[position - 1] ?? 0) + 1
        ? `[...]\n${chunks[index]}`
        : chunks[index],
    )
    .join("");
};

/**
 * Workbooks often open with instruction sheets ("# Sheet" sections), so a
 * plain cut can miss the items. Every sheet gets a short head; the rest of
 * the budget goes to the largest sheets, which hold the buy lines.
 */
const sampleText = (text: string) => {
  const sheets = text.split(/(?=^# )/m);
  if (sheets.length <= 1) return itemFocusedText(text);
  const take = sheets.map((sheet) => Math.min(sheet.length, SHEET_HEAD_CHARS));
  let left = SAMPLE_CHARS - take.reduce((sum, value) => sum + value, 0);
  [...sheets.keys()]
    .sort((a, b) => (sheets[b]?.length ?? 0) - (sheets[a]?.length ?? 0))
    .forEach((index) => {
      const extra = Math.max(0, Math.min(left, (sheets[index]?.length ?? 0) - (take[index] ?? 0)));
      take[index] = (take[index] ?? 0) + extra;
      left -= extra;
    });
  return sheets.map((sheet, index) => sheet.slice(0, take[index])).join("\n");
};

type SampleDocument = {
  block: Anthropic.ContentBlockParam;
  /** Plain text sent to the AI; empty for scans and images. */
  text: string;
};

const textSample = (title: string, fullText: string): SampleDocument => {
  const text = sampleText(fullText);
  return {
    block: {
      type: "document",
      title,
      source: { type: "text", media_type: "text/plain", data: text },
    },
    text,
  };
};

/** The first part of the document: enough line items to see its columns. */
const readSample = async (
  filePath: string,
  originalName: string,
): Promise<SampleDocument | null> => {
  const buffer = await fs.readFile(filePath);
  const ext = extensionOf(originalName) || extensionOf(filePath);
  const imageMedia = IMAGE_MEDIA[ext];
  if (imageMedia) {
    return {
      block: {
        type: "image",
        source: { type: "base64", media_type: imageMedia, data: buffer.toString("base64") },
      },
      text: "",
    };
  }
  if (ext === ".pdf") {
    // A bounded number of pages is read, so long PDFs stay fast.
    const [textPages] = await splitPdfParts(buffer, TEXT_PAGES);
    if (!textPages) return null;
    const { text } = await pdfRowText(textPages);
    if (textIsUsable(text)) return textSample(originalName, text);
    const [firstPages] = await splitPdfParts(buffer, SCAN_PAGES);
    if (!firstPages) return null;
    return {
      block: {
        type: "document",
        title: originalName,
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: firstPages.toString("base64"),
        },
      },
      text: "",
    };
  }
  const text = await officePlainText(buffer, ext);
  return text.trim() ? textSample(originalName, text) : null;
};

const normalLabel = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, "");

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, KEY_SLUG_MAX_CHARS) || "field";

const CUSTOM_ROLES = [
  FIELD_MATCH_ROLES.NONE,
  FIELD_MATCH_ROLES.CATEGORY,
  FIELD_MATCH_ROLES.MAKER,
  FIELD_MATCH_ROLES.PARENT_OEM,
  FIELD_MATCH_ROLES.DESCRIPTIVE,
] as const;

const text = (value: unknown) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

const detectTemplateFields = async (
  filePath: string,
  originalName: string,
): Promise<FieldSuggestions> => {
  if (!env.anthropicApiKey) {
    throw AppError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      "AI API key is not configured.",
      { code: "CLAUDE_NOT_CONFIGURED" },
    );
  }
  const sample = await readSample(filePath, originalName);
  if (!sample) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "No readable text was found in this document.",
      { code: "DOCUMENT_UNREADABLE" },
    );
  }

  const catalog = listFieldCatalog(FIELD_LEVELS.LINE);
  const catalogText = catalog
    .map(
      (entry) =>
        `- ${entry.key} (${entry.label})${entry.isDefault ? " [always included]" : ""}: ${entry.description}`,
    )
    .join("\n");

  const tool: Anthropic.Tool = {
    name: TOOL_NAME,
    description: "Save which catalogue fields the document shows and which new line-item fields it needs.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        matched: {
          type: "array",
          description: "Catalogue fields (always-included ones too) this document's buy lines show a value for.",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              key: { type: "string", enum: catalog.map((entry) => entry.key) },
              printedLabel: { type: "string", description: "The column or label as printed." },
              sampleValue: { type: "string", description: "One value from a buy line, copied as printed." },
            },
            required: ["key", "printedLabel", "sampleValue"],
          },
        },
        suggested: {
          type: "array",
          description: `Per-line data the catalogue does not cover. At most ${MAX_SUGGESTIONS}.`,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              label: { type: "string", description: "Short field name, e.g. Valve Body Rating." },
              printedLabel: {
                type: "string",
                description: "The column heading or line label exactly as printed in the document.",
              },
              printedOn: {
                type: "string",
                enum: [PRINTED_ON.EACH_LINE, PRINTED_ON.ONCE_PER_DOCUMENT],
                description: "EACH_LINE when every buy line has its own value (a column, or a label inside each item block). ONCE_PER_DOCUMENT when it is printed once for the whole RFQ (header, cover page, footer).",
              },
              dataType: {
                type: "string",
                enum: [...CUSTOM_FIELD_DATA_TYPES],
                description: "TEXT, NUMBER, DATE, LIST (several values) or KEY_VALUE (name/value pairs).",
              },
              description: {
                type: "string",
                description: "An instruction for an extractor that reads one buy line at a time, in one or two sentences: what the value is, the label(s) it is printed under, and how to write it, with one example. Never describe page position (above or below another row), since layouts vary.",
              },
              customerInternal: {
                type: "boolean",
                description: "True when the value only means something inside the customer's organisation (internal tracking, cost-centre, requisitioner or department codes) and should not be sent to suppliers.",
              },
              matchRole: {
                type: "string",
                enum: [...CUSTOM_ROLES],
                description: "CATEGORY: a product class or commodity group. MAKER: a manufacturer or brand name. PARENT_OEM: the maker of the parent equipment a spare belongs to. DESCRIPTIVE: a technical detail that tells similar products apart. NONE: anything else (references, dates, logistics).",
              },
              sampleValue: { type: "string", description: "One value from a buy line, copied as printed." },
            },
            required: ["label", "printedLabel", "printedOn", "dataType", "description", "customerInternal", "matchRole", "sampleValue"],
          },
        },
      },
      required: ["matched", "suggested"],
    },
  };

  const client = createClaudeClient({ timeout: CLAUDE_TIMEOUT_MS,
    maxRetries: CLAUDE_MAX_RETRIES,
  });
  const ask = () =>
    withClaudeSlot(() =>
      client.messages.create({
        model: env.fieldSuggestionModel,
        max_tokens: MAX_OUTPUT_TOKENS,
        tools: [tool],
        tool_choice: { type: "tool", name: TOOL_NAME },
        messages: [
          {
            role: "user",
            content: [
              sample.block,
              {
                type: "text",
                text: [
                  `This is the start of a sample customer RFQ ("${originalName}"). We are setting up a line-item template for documents like it. Every buy line has the same fields, so the first few lines are enough.`,
                  "Our field catalogue:",
                  catalogText,
                  `Call ${TOOL_NAME} once.`,
                  "matched: every catalogue field, always-included ones too, that the buy lines show a value for (a column, a label in each item block, or a row in the item's long text). A manufacturer part number (MPN, Mfr Part No, Manufacturer Number) belongs to manufacturers. Skip fields the document does not show.",
                  "suggested: data printed per buy line that no catalogue field covers. Only line-item data the buyer gives, never RFQ header details (RFQ number, buyer, dates, Incoterm), commercial terms, bid-form boxes the supplier must fill in (price, lead time, offered make), or page headers. Never suggest something a catalogue field already covers under another name.",
                  "Suggest only values the document prints under their own column heading or their own label on each buy line. Do not split the item description or its specification text into parts (size, material, rating, model, dimensions): Short Description, Technical Specification and Specifications already hold those. Return an empty list when nothing is missing — that is the usual answer.",
                ].join("\n"),
              },
            ],
          },
        ],
      }),
    );

  // Sampling cannot be pinned on current models, so the same document can
  // come back slightly different. Ask several times at once and keep only
  // what most runs agree on: the same upload gives the same result.
  const settled = await Promise.allSettled(
    Array.from({ length: SUGGESTION_RUNS }, ask),
  );
  const responses = settled.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  if (!responses.length) {
    throw (settled[0] as PromiseRejectedResult).reason;
  }
  const usage: ExtractionTokenUsage = {
    inputTokens: 0,
    outputTokens: 0,
    model: env.fieldSuggestionModel,
  };
  responses.forEach((response) => {
    usage.inputTokens += response.usage.input_tokens ?? 0;
    usage.outputTokens += response.usage.output_tokens ?? 0;
  });
  console.info(
    `Template field suggestion for "${originalName}": ${responses.length} runs, ${usage.inputTokens} in / ${usage.outputTokens} out tokens.`,
  );
  const majority = Math.floor(responses.length / 2) + 1;
  const runs = responses.map((response) => {
    const call = response.content.find(
      (block) => block.type === "tool_use" && block.name === TOOL_NAME,
    );
    const raw = (call?.type === "tool_use" ? call.input : {}) as {
      matched?: unknown[];
      suggested?: unknown[];
    };
    return {
      matched: (raw.matched ?? []).map(
        (item) => (item ?? {}) as Record<string, unknown>,
      ),
      suggested: (raw.suggested ?? []).map(
        (item) => (item ?? {}) as Record<string, unknown>,
      ),
    };
  });

  // Catalogue fields: kept when most runs found them, in catalogue order.
  const byKey = new Map(catalog.map((entry) => [entry.key, entry]));
  const firstSeen = new Map<string, Record<string, unknown>>();
  const votes = new Map<string, number>();
  runs.forEach((run) => {
    new Set(run.matched.map((row) => text(row.key))).forEach((key) => {
      if (!byKey.has(key)) return;
      votes.set(key, (votes.get(key) ?? 0) + 1);
      if (!firstSeen.has(key)) {
        firstSeen.set(key, run.matched.find((row) => text(row.key) === key) ?? {});
      }
    });
  });
  const matched: MatchedFieldSuggestion[] = catalog
    .filter((entry) => (votes.get(entry.key) ?? 0) >= majority)
    .map((entry) => {
      const row = firstSeen.get(entry.key) ?? {};
      return {
        key: entry.key,
        label: entry.label,
        printedLabel: text(row.printedLabel),
        sampleValue: text(row.sampleValue).slice(0, SAMPLE_VALUE_MAX_CHARS),
        isDefault: entry.isDefault,
      };
    });

  // A suggestion must point at its own printed column or label: one that is
  // really in the document (when we have its text) and that no other
  // suggestion also uses — several fields from one column means the AI
  // split a description apart, which the catalogue already covers.
  const docText = normalLabel(sample.text);
  const matchedColumns = new Set(
    matched.map((match) => normalLabel(match.printedLabel)),
  );
  const ownColumns = (rows: Record<string, unknown>[]) => {
    const labelUses = new Map<string, number>();
    rows.forEach((row) => {
      const printed = normalLabel(text(row.printedLabel));
      labelUses.set(printed, (labelUses.get(printed) ?? 0) + 1);
    });
    return rows.filter((row) => {
      // Header values (printed once per RFQ) are not line-item fields.
      if (text(row.printedOn) !== PRINTED_ON.EACH_LINE) return false;
      const printed = normalLabel(text(row.printedLabel));
      if (!printed || (labelUses.get(printed) ?? 0) > 1) return false;
      // Already read into a catalogue field.
      if (matchedColumns.has(printed)) return false;
      // A column the document leaves blank ("---", "N/A") is not worth a field.
      if (!normalLabel(text(row.sampleValue)).replace(/^na$/, "")) return false;
      return !docText || docText.includes(printed);
    });
  };

  // New fields: grouped by the printed column, kept when most runs agree.
  const columnVotes = new Map<string, { count: number; row: Record<string, unknown> }>();
  runs.forEach((run) => {
    ownColumns(run.suggested).forEach((row) => {
      const printed = normalLabel(text(row.printedLabel));
      const current = columnVotes.get(printed);
      columnVotes.set(printed, { count: (current?.count ?? 0) + 1, row: current?.row ?? row });
    });
  });
  const rows = [...columnVotes.values()]
    .filter((vote) => vote.count >= majority)
    .map((vote) => vote.row);

  // Drop suggestions that only rename a catalogue field, line or RFQ level.
  const taken = new Set(
    [...catalog, ...listFieldCatalog(FIELD_LEVELS.RFQ)].map((entry) =>
      normalLabel(entry.label),
    ),
  );
  const keys = new Set<string>();
  const suggested: NewFieldSuggestion[] = [];
  rows.forEach((row) => {
    if (suggested.length >= MAX_SUGGESTIONS) return;
    const label = text(row.label).slice(0, CUSTOM_FIELD_LIMITS.LABEL_MAX_CHARS);
    const normal = normalLabel(label);
    if (!normal || taken.has(normal)) return;
    taken.add(normal);
    let key = `${CUSTOM_FIELD_PREFIX}${slug(label)}`;
    for (let index = 2; keys.has(key); index += 1) {
      key = `${CUSTOM_FIELD_PREFIX}${slug(label)}_${index}`;
    }
    keys.add(key);
    const dataType = (CUSTOM_FIELD_DATA_TYPES as readonly string[]).includes(
      text(row.dataType),
    )
      ? (text(row.dataType) as FieldDataType)
      : FIELD_DATA_TYPES.TEXT;
    const matchRole = (CUSTOM_ROLES as readonly string[]).includes(
      text(row.matchRole),
    )
      ? (text(row.matchRole) as CustomMatchRole)
      : FIELD_MATCH_ROLES.NONE;
    suggested.push({
      key,
      label,
      dataType,
      description: text(row.description).slice(
        0,
        CUSTOM_FIELD_LIMITS.DESCRIPTION_MAX_CHARS,
      ),
      matchRole,
      sampleValue: text(row.sampleValue).slice(0, SAMPLE_VALUE_MAX_CHARS),
      showToSupplier: row.customerInternal !== true,
    });
  });

  return {
    matched,
    suggested,
    usage: { ...usage, costUsd: tokenCostUsd(usage) },
  };
};

/** Results by file content, so re-uploading the same document never changes the answer. */
const CACHE_LIMIT = 200;
const resultsByFile = new Map<string, FieldSuggestions>();

export const suggestTemplateFields = async (
  filePath: string,
  originalName: string,
): Promise<FieldSuggestions> => {
  const fileHash = createHash("sha256")
    .update(await fs.readFile(filePath))
    .digest("hex");
  const cached = resultsByFile.get(fileHash);
  if (cached) {
    return {
      ...cached,
      usage: { inputTokens: 0, outputTokens: 0, model: cached.usage.model, costUsd: 0 },
    };
  }
  const result = await detectTemplateFields(filePath, originalName);
  resultsByFile.set(fileHash, result);
  if (resultsByFile.size > CACHE_LIMIT) {
    const oldest = resultsByFile.keys().next().value;
    if (oldest) resultsByFile.delete(oldest);
  }
  return result;
};
