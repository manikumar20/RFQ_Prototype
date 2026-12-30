import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { env } from "../../config/env.js";
import type {
  LineManufacturerOption,
  RfqLineItemInput,
} from "../../types/rfq.js";
import { withManufacturerOptions } from "./lineManufacturers.js";
import { emptyTokenUsage, type ExtractionTokenUsage } from "./extractionTokens.js";
import {
  parseSources,
  SOURCES_PROMPT,
  sourcesSchema,
  type SourceRef,
} from "./fieldEvidence.js";
import { callModel } from "../ai/callModel.js";
import { FIELD_LEVELS, listFieldCatalog } from "../../config/fieldCatalog.js";
import type { TemplateField } from "../../types/templates.js";
import {
  cleanExtraFields,
  extraFieldSchema,
} from "../templates/extraFieldValues.js";

const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_TEXT_CHARS = 100_000;
/** Whole documents stream back many items, so this call gets a longer timeout. */
const EXTRACTION_TIMEOUT_MS = 300_000;
/** Room for the items, their sources and the model's thinking. */
const MAX_OUTPUT_TOKENS = 32_000;
const TOOL_NAME = "save_line_items";
const PROMPT_VERSION = "2026-12-29.1";
const PRODUCT_NAME_MAX_CHARS = 200;
const TECH_SPEC_MAX_CHARS = 4000;

const IMAGE_MEDIA: Record<
  string,
  "image/jpeg" | "image/png" | "image/gif" | "image/webp"
> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

const fieldSchema = z.preprocess((value) => asField(value), z.string());

type ExtractedItem = {
  customerItemNumber: string;
  description: string;
  productName: string;
  manufacturers: { name: string; partNumber: string }[];
  manufacturer: string;
  partNumber: string;
  quantity: string;
  unitOfMeasure: string;
  currency: string;
  technicalSpecification: string;
  sources: string[];
  extraFields?: unknown;
};

/** An item as read, with line references that code still has to look up. */
export type ReadItem = { item: RfqLineItemInput; sources: SourceRef[] };

const extractedItemSchema = z.object({
  customerItemNumber: fieldSchema.optional().default(""),
  description: fieldSchema.optional().default(""),
  productName: fieldSchema.optional().default(""),
  manufacturers: z
    .array(
      z.object({
        name: fieldSchema.optional().default(""),
        partNumber: fieldSchema.optional().default(""),
      }),
    )
    .optional()
    .default([]),
  manufacturer: fieldSchema.optional().default(""),
  partNumber: fieldSchema.optional().default(""),
  quantity: fieldSchema.optional().default(""),
  unitOfMeasure: fieldSchema.optional().default(""),
  currency: fieldSchema.optional().default(""),
  technicalSpecification: fieldSchema.optional().default(""),
  sources: z.array(fieldSchema).optional().default([]),
  extraFields: z.unknown().optional(),
});

/**
 * The list as a whole; each row is then checked with extractedItemSchema, so
 * one bad row is counted and reported without losing the others.
 */
const toolInputSchema = z.object({ items: z.array(z.unknown()) });

const DEFAULT_KEYS = listFieldCatalog(FIELD_LEVELS.LINE)
  .filter((field) => field.isDefault)
  .map((field) => field.key);

const EXTRACT_TOOL: Anthropic.Tool = {
  name: TOOL_NAME,
  // Items arrive while they are written; callModel validates the result.
  eager_input_streaming: true,
  description:
    "Save every requested RFQ line item extracted from the attached document.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      items: {
        type: "array",
        description:
          "Requested materials, spares, or services. Skip questionnaire rows.",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            customerItemNumber: {
              type: "string",
              description:
                "Printed item / line / position number only. Keep dots and leading zeros. Never put this in description or productName.",
            },
            description: {
              type: "string",
              description:
                "The item text for this buy line — short text, Description column, or title after the item number.",
            },
            productName: {
              type: "string",
              description:
                "Short readable catalog name you write from the description. Empty if there is no description.",
            },
            manufacturers: {
              type: "array",
              description:
                "Every manufacturer option on this buy line, each with its own part number. Empty array only when the line lists none.",
              items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  name: {
                    type: "string",
                    description:
                      "Company name only — not vendor id, city, country, or street.",
                  },
                  partNumber: {
                    type: "string",
                    description:
                      "That manufacturer's MPN, Material No, P/N, or equivalent.",
                  },
                },
                required: ["name", "partNumber"],
              },
            },
            manufacturer: {
              type: "string",
              description: "First manufacturer name if manufacturers is empty.",
            },
            partNumber: {
              type: "string",
              description: "First part number if manufacturers is empty.",
            },
            quantity: {
              type: "string",
              description: "Quantity number only. Never include the unit.",
            },
            unitOfMeasure: {
              type: "string",
              description:
                "Short standard unit code only (PCS, SET, KG, M, L, BOX). Convert a printed word yourself (Pieces, PCE, Each, EA, Nos → PCS). Never include the quantity.",
            },
            currency: {
              type: "string",
              description:
                "3-letter ISO code only. Convert a printed name yourself (US Dollar → USD, UAE Dirham → AED). Use the document currency on every line unless that line shows a different one.",
            },
            technicalSpecification: {
              type: "string",
              description:
                "Notes, classification, PO text, size, or spec on this line. Not a separate line.",
            },
            sources: sourcesSchema(DEFAULT_KEYS),
          },
          required: [
            "customerItemNumber",
            "description",
            "productName",
            "manufacturers",
            "manufacturer",
            "partNumber",
            "quantity",
            "unitOfMeasure",
            "currency",
            "technicalSpecification",
            "sources",
          ],
        },
      },
    },
    required: ["items"],
  },
};

type ItemsSchema = {
  items: { properties: Record<string, unknown>; required: string[] };
};

/**
 * The base tool plus an extraFields object holding the template's optional
 * fields. With no optional fields (Default template) the base tool is used.
 */
const extractToolFor = (extraFields: TemplateField[]): Anthropic.Tool => {
  if (!extraFields.length) return EXTRACT_TOOL;
  const base = (EXTRACT_TOOL.input_schema.properties as { items: ItemsSchema })
    .items;
  return {
    ...EXTRACT_TOOL,
    input_schema: {
      ...EXTRACT_TOOL.input_schema,
      properties: {
        items: {
          ...base,
          items: {
            ...base.items,
            properties: {
              ...base.items.properties,
              sources: sourcesSchema([
                ...DEFAULT_KEYS,
                ...extraFields.map((field) => field.key),
              ]),
              extraFields: {
                type: "object",
                additionalProperties: false,
                description:
                  "Template fields for this buy line. Use an empty string or empty array when the line does not show the value. Never guess.",
                properties: Object.fromEntries(
                  extraFields.map((field) => [field.key, extraFieldSchema(field)]),
                ),
                required: extraFields.map((field) => field.key),
              },
            },
            required: [...base.items.required, "extraFields"],
          },
        },
      },
    },
  };
};

const asField = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) {
    return value
      .map((entry) => asField(entry))
      .filter(Boolean)
      .join("; ");
  }
  return String(value).trim();
};

const cleanField = (value: string): string => value.trim();

export const preferProductName = (base: string, extra: string) =>
  extra.trim() || base.trim();

const toLineItem = (
  raw: ExtractedItem,
  extraDefs: TemplateField[],
): RfqLineItemInput => {
  const description = cleanField(raw.description);
  const manufacturers: LineManufacturerOption[] = (raw.manufacturers ?? [])
    .map((option) => ({
      name: cleanField(option.name),
      partNumber: cleanField(option.partNumber),
    }))
    .filter((option) => option.name || option.partNumber);
  return withManufacturerOptions({
    customerItemNumber: cleanField(raw.customerItemNumber),
    description,
    productName: cleanField(raw.productName).slice(0, PRODUCT_NAME_MAX_CHARS),
    manufacturers,
    manufacturer: cleanField(raw.manufacturer),
    partNumber: cleanField(raw.partNumber),
    quantity: cleanField(raw.quantity),
    unitOfMeasure: cleanField(raw.unitOfMeasure),
    currency: cleanField(raw.currency),
    technicalSpecification: cleanField(raw.technicalSpecification).slice(
      0,
      TECH_SPEC_MAX_CHARS,
    ),
    ...(extraDefs.length
      ? { extraFields: cleanExtraFields(extraDefs, raw.extraFields) }
      : {}),
  });
};

const takeCompleteJsonObjects = (source: string): unknown[] => {
  const start = source.indexOf("[");
  if (start < 0) return [];
  const objects: unknown[] = [];
  let index = start + 1;
  while (index < source.length) {
    while (
      index < source.length &&
      (source[index] === " " ||
        source[index] === "\n" ||
        source[index] === "\r" ||
        source[index] === "\t" ||
        source[index] === ",")
    ) {
      index += 1;
    }
    if (source[index] !== "{") break;
    const objectStart = index;
    let depth = 0;
    let inString = false;
    let escape = false;
    let closed = false;
    for (; index < source.length; index += 1) {
      const ch = source[index] ?? "";
      if (inString) {
        if (escape) {
          escape = false;
          continue;
        }
        if (ch === "\\") {
          escape = true;
          continue;
        }
        if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }
      if (ch === "{") depth += 1;
      if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          index += 1;
          closed = true;
          break;
        }
      }
    }
    if (!closed) break;
    try {
      objects.push(JSON.parse(source.slice(objectStart, index)));
    } catch {
      break;
    }
  }
  return objects;
};

const parseRows = (
  rows: unknown[],
  extraDefs: TemplateField[],
): { items: ReadItem[]; rejected: number } => {
  let rejected = 0;
  const items = rows.flatMap((row) => {
    const parsed = extractedItemSchema.safeParse(row);
    if (!parsed.success) {
      rejected += 1;
      return [];
    }
    const item = toLineItem(parsed.data, extraDefs);
    if (!hasExtractedIdentity(item)) return [];
    return [{ item, sources: parseSources(parsed.data.sources) }];
  });
  return { items, rejected };
};

const hasExtractedIdentity = (item: RfqLineItemInput) =>
  Boolean(
    item.description ||
    item.productName ||
    item.partNumber ||
    item.manufacturer ||
    item.manufacturers.some((option) => option.name || option.partNumber),
  );

const isReadyItem = (item: RfqLineItemInput) =>
  hasExtractedIdentity(item) &&
  Boolean(
    item.quantity ||
    item.unitOfMeasure ||
    item.manufacturer ||
    item.partNumber ||
    item.manufacturers.some((option) => option.name || option.partNumber),
  );

const itemPersistKey = (item: RfqLineItemInput, index: number) =>
  item.customerItemNumber.trim() || `row:${index}`;

const itemPersistSig = (item: RfqLineItemInput) =>
  [
    item.customerItemNumber,
    item.description,
    item.productName,
    item.quantity,
    item.unitOfMeasure,
    item.currency,
    item.manufacturer,
    item.partNumber,
    JSON.stringify(item.manufacturers ?? []),
    JSON.stringify(item.extraFields ?? {}),
  ].join("|");

const userContent = (
  buffer: Buffer,
  originalName: string,
  ext: string,
  officeText: string,
  extraDefs: TemplateField[],
): Anthropic.ContentBlockParam[] => {
  const blocks: Anthropic.ContentBlockParam[] = [];
  const imageMedia = IMAGE_MEDIA[ext];
  const trimmedText = officeText.trim();

  if (trimmedText) {
    blocks.push({
      type: "document",
      title: originalName,
      source: {
        type: "text",
        media_type: "text/plain",
        data: trimmedText.slice(0, MAX_TEXT_CHARS),
      },
    });
  } else if (ext === ".pdf" && buffer.length <= MAX_PDF_BYTES) {
    blocks.push({
      type: "document",
      title: originalName,
      source: {
        type: "base64",
        media_type: "application/pdf",
        data: buffer.toString("base64"),
      },
    });
  } else if (imageMedia && buffer.length <= MAX_IMAGE_BYTES) {
    blocks.push({
      type: "image",
      source: {
        type: "base64",
        media_type: imageMedia,
        data: buffer.toString("base64"),
      },
    });
  }

  blocks.push({
    type: "text",
    text: [
      ext === ".txt"
        ? `Extract every requested buy line from this customer email body ("${originalName}"). If this is only a part of the message, extract every buy line in this part.`
        : `Extract every requested buy line from this customer RFQ file named "${originalName}". If this is only a part of the file, extract every buy line in this part.`,
      ext === ".txt"
        ? "This text is the customer email. Buy lines may be written in the message. Read them in order."
        : trimmedText
          ? "The rows below are the file text. Read them in order."
          : "These are buyer requests, not vendor quotes. Use OCR on scans and embedded images.",
      "Layouts vary (RFX printouts, Excel bid sheets, PDF tables, Word specs, enquiry workbooks). The attachment may be HTML, Word XML, or a table dump — read the visible labels and values yourself, including HTML entities. Map whatever labels and columns this file uses. Do not invent values.",
      "A buy line is a material, spare, or service the supplier must quote. A numbered row is not a buy line when it is a question, instruction, attachment, commercial term, or bid-form field.",
      "Treat each buy line as one block: from its item number (or table row) until the next item. Collect quantity, unit, manufacturers, part numbers, and notes from that whole block. Do not stop at the title. Do not write an item object until that block's description, quantity, unit, currency, and manufacturers are filled. Then write the complete object and move on.",
      "customerItemNumber: the printed item/line/position number only. Keep every dot and leading zero. If the title starts with that number, put the number here and the rest in description. Never use the RFQ, PR, event, or file number. Do not invent a number. A digit inside a product code is not an item number.",
      "description: the item text. Do not leave it empty when the row has item text.",
      "productName: a short readable catalog name you write from the description. Do not copy a class/material code, long PO text, manufacturer, or part number. Leave empty when there is no description.",
      "manufacturers: one object per manufacturer option on this buy line. Find them wherever this file puts them — Manufacturer / Mfr / OEM columns, P/N or MPN beside a company name, or a part number paired later in the same block with a company name. Empty bid-form manufacturer boxes are not makers. Company name only — not vendor id, city, country, or street. Do not join names into one string. Do not invent a maker or part number. Never emit a manufacturer as its own line.",
      "partNumber and manufacturer strings are fallbacks only when manufacturers is empty.",
      "quantity and unitOfMeasure are two fields. quantity: the number only. unitOfMeasure: a short standard code, not the printed spelling. Convert any notation yourself: Pieces, Piece, PCS, PCE, PC, Each, EA, Nos, No, Nr → PCS. Other examples: kilogram/kgs → KG, metre/meter/mtr → M, litre/liter → L, set/sets → SET, box/boxes → BOX. Use the same code for the same unit on every line. If the file prints quantity and unit together, split them yourself. If the block shows a quantity, always return it.",
      "currency: a 3-letter ISO code from the printed Currency / RFP Currency field, stamps, or line columns. Convert a printed name yourself (US Dollar → USD, UAE Dirham → AED, Euro → EUR). If the file has one header currency, put that ISO code on every buy line unless a line shows a different currency. Do not infer AED from a UAE buyer or ADNOC name when the file prints US Dollar. Leave empty only when the file shows no currency at all.",
      "technicalSpecification: at most two short sentences for this line. Do not paste classification lists, characteristics, or page headers.",
      ...(extraDefs.length
        ? [
            `extraFields: fill ${extraDefs.map((field) => field.key).join(", ")} from this buy line's own block (its long text, classification, MPN and inspection sections included). Leave a field empty when this line does not show it — never copy a value from another line or guess.`,
          ]
        : []),
      "Keep every buy line that has a description, manufacturer, or part number.",
      "Never output placeholders such as UNKNOWN, N/A, None, or null.",
      SOURCES_PROMPT,
      `Answer only by calling ${TOOL_NAME}, once.`,
      "Put items in file order. Keep every object compact and emit every buy line in this part. A numbered row with a material number, quantity, and unit is its own buy line even when a long specification follows it.",
    ].join(" "),
  });

  return blocks;
};

export const extractLineItemsWithClaude = async (input: {
  buffer: Buffer;
  originalName: string;
  ext: string;
  officeText: string;
  onBatch: (items: ReadItem[]) => Promise<void>;
  /** The template's optional fields; empty for the Default template. */
  extraFields?: TemplateField[];
  rfqId: number | null;
}): Promise<{
  items: RfqLineItemInput[];
  /** Rows the model wrote in a shape that failed validation. */
  rejected: number;
  truncated: boolean;
  usage: ExtractionTokenUsage;
}> => {
  const extraDefs = (input.extraFields ?? []).filter((field) => !field.isDefault);
  const content = userContent(
    input.buffer,
    input.originalName,
    input.ext,
    input.officeText,
    extraDefs,
  );
  const hasFile = content.some(
    (block) => block.type === "document" || block.type === "image",
  );
  if (!hasFile) {
    return {
      items: [],
      rejected: 0,
      truncated: false,
      usage: emptyTokenUsage(),
    };
  }

  try {
    const persisted = new Map<string, string>();
    let persistQueue: Promise<void> = Promise.resolve();
    const emitItems = (all: ReadItem[], readyOnly: boolean) => {
      const rows = all.filter(({ item }, index) => {
        if (readyOnly && !isReadyItem(item)) return false;
        const key = itemPersistKey(item, index);
        const signature = itemPersistSig(item);
        if (persisted.get(key) === signature) return false;
        persisted.set(key, signature);
        return true;
      });
      if (!rows.length) return;
      persistQueue = persistQueue.then(() => input.onBatch(rows));
      // The failure is thrown where the queue is awaited below.
      persistQueue.catch(() => undefined);
    };

    let received = "";
    const { data, truncated, usage } = await callModel({
      purpose: "line_items",
      promptVersion: PROMPT_VERSION,
      model: env.anthropicModel,
      maxTokens: MAX_OUTPUT_TOKENS,
      effort: "low",
      timeoutMs: EXTRACTION_TIMEOUT_MS,
      system:
        "You are an RFQ line-item extractor. Inspect the file and keep only rows that request a material, spare, or service. Write one compact buy line (description, quantity, unit, currency, manufacturers) then the next, until every buy line in this part is written. Do not paste long specifications. Do not write item-number-only objects. Map whatever labels this file uses. Do not invent values. Manufacturer is the company name only. Skip questions, instructions, attachments, and commercial terms.",
      content,
      output: { tool: extractToolFor(extraDefs), schema: toolInputSchema },
      rfqId: input.rfqId,
      acceptTruncated: true,
      onToolJson: (json) => {
        received = json;
        emitItems(parseRows(takeCompleteJsonObjects(json), extraDefs).items, true);
      },
    });
    // The last row of a cut-off reply may hold half a value ("1" of "100"),
    // so only rows that were written to the end count.
    const { items, rejected } = parseRows(
      truncated ? takeCompleteJsonObjects(received) : (data?.items ?? []),
      extraDefs,
    );
    emitItems(items, false);
    await persistQueue;
    console.info(
      `AI extracted ${items.length} line item(s) from ${input.originalName} (${truncated ? "cut off" : "done"}, in ${usage.inputTokens}, out ${usage.outputTokens}).`,
    );
    return {
      items: items.map((row) => row.item),
      rejected,
      truncated,
      usage,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(
      `AI line-item extraction failed for ${input.originalName}: ${message}`,
    );
    throw error instanceof Error
      ? error
      : new Error(`Line item extraction failed for ${input.originalName}.`);
  }
};
