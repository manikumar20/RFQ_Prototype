import fs from "node:fs/promises";
import { z } from "zod";
import { env } from "../../config/env.js";
import { getPool } from "../../db/_shared/index.js";
import type { QuoteLine, QuoteTerms } from "../../types/quotes.js";
import { callModel } from "../ai/callModel.js";
import { extensionOf } from "../rfq/documentLines.js";
import { storedFilePath } from "../rfq/documentFiles.js";
import { officePlainText, pdfRowText } from "../rfq/documentText.js";
import { parseAmount } from "./comparison.js";

const PROMPT_VERSION = "2026-12-29.1";
const MAX_TOKENS = 16_000;
const TEXT_MAX_CHARS = 120_000;

const text = z.string().max(4000).default("");
const answerSchema = z.object({
  currency: text,
  validUntil: text,
  deliveryTerms: text,
  paymentTerms: text,
  freight: text,
  taxes: text,
  exclusions: text,
  lines: z
    .array(
      z.object({
        item: text, unitPrice: text, quantity: text, unit: text, leadTimeDays: text, deviation: text,
      }),
    )
    .max(2000),
});

const strings = (fields: Record<string, string>) => ({
  type: "object" as const,
  properties: Object.fromEntries(
    Object.entries(fields).map(([key, description]) => [key, { type: "string", description }]),
  ) as Record<string, unknown>,
  required: Object.keys(fields),
});

const TERMS = strings({
  currency: "Three-letter currency code of the prices.",
  validUntil: "Date the quote is valid until, as YYYY-MM-DD.",
  deliveryTerms: "Delivery terms as printed.",
  paymentTerms: "Payment terms as printed.",
  freight: "Total freight amount as printed.",
  taxes: "Total duties and taxes amount as printed.",
  exclusions: "What the quote leaves out, as printed.",
});
const LINE = strings({
  item: "Item number, as in the list of items.",
  unitPrice: "Price for one unit, as printed.",
  quantity: "Quoted quantity, as printed.",
  unit: "Unit of measure, as printed.",
  leadTimeDays: "Lead time in days, digits only.",
  deviation: "Any difference from what was asked, as printed.",
});

type ReplySource = {
  bodyText: string;
  files: { fileName: string; storedName: string }[];
};

const loadReply = async (replyId: number): Promise<ReplySource> => {
  const { rows } = await getPool().query(
    `SELECT r.body_text, COALESCE((
       SELECT jsonb_agg(jsonb_build_object('fileName', a.file_name, 'storedName', a.stored_name) ORDER BY a.id)
       FROM reply_attachments a WHERE a.reply_id = r.id AND a.stored_name <> ''), '[]') AS files
     FROM rfq_supplier_enquiry_replies r WHERE r.id = $1`,
    [replyId],
  );
  return { bodyText: rows[0]?.body_text ?? "", files: rows[0]?.files ?? [] };
};

const fileText = async (storedName: string, fileName: string) => {
  const content = await fs.readFile(storedFilePath(storedName));
  const extension = extensionOf(fileName);
  return extension === ".pdf" ? pdfRowText(content) : officePlainText(content, extension);
};

/**
 * Reads the prices in a supplier's reply. A value the document does not
 * contain stays empty, whatever the model says. Null when there is no price.
 */
export const readQuote = async (
  rfqId: number,
  replyId: number,
  items: { lineItemId: number; item: string; description: string }[],
): Promise<(QuoteTerms & { sourceName: string; lines: QuoteLine[] }) | null> => {
  const reply = await loadReply(replyId);
  const parts: string[] = [`Email:\n${reply.bodyText}`];
  for (const file of reply.files) {
    parts.push(`File ${file.fileName}:\n${await fileText(file.storedName, file.fileName)}`);
  }
  const source = parts.join("\n\n").slice(0, TEXT_MAX_CHARS);
  if (!env.anthropicApiKey || !/\d/.test(source)) return null;

  const { data } = await callModel({
    purpose: "quote",
    promptVersion: PROMPT_VERSION,
    model: env.anthropicModel,
    maxTokens: MAX_TOKENS,
    effort: "low",
    rfqId,
    system:
      "Read the supplier's quotation and call save_quote. Copy values as printed. Leave a value empty when the quotation does not state it; never work one out or guess.",
    content: [
      { type: "document", source: { type: "text", media_type: "text/plain", data: source } },
      {
        type: "text",
        text: `Items asked for:\n${items.map((row) => `${row.item}: ${row.description}`).join("\n")}`,
      },
    ],
    output: {
      tool: {
        name: "save_quote",
        description: "Saves the values printed in the quotation.",
        input_schema: {
          ...TERMS,
          properties: { ...TERMS.properties, lines: { type: "array", items: LINE } },
          required: [...TERMS.required, "lines"],
        },
      },
      schema: answerSchema,
    },
  });
  if (!data) return null;

  const printedLines = source.split("\n");
  /** The document line that holds this value; undefined when it is nowhere. */
  const lineWith = (value: string, item = "") => {
    const holding = printedLines.filter((line) => value.trim() && line.includes(value.trim()));
    return holding.find((line) => item && line.includes(item)) ?? holding[0];
  };
  const amount = (value: string) => (lineWith(value) ? parseAmount(value) : null);
  const positive = (value: string) => amount(value) || null;

  const lines = items.map(({ lineItemId, item }): QuoteLine => {
    const read = data.lines.find((row) => row.item.trim().toLowerCase() === item.trim().toLowerCase());
    const unitPrice = read ? positive(read.unitPrice) : null;
    const lead = read ? amount(read.leadTimeDays) : null;
    return {
      lineItemId,
      unitPrice,
      quantity: read ? positive(read.quantity) : null,
      unit: read?.unit.trim() ?? "",
      leadTimeDays: lead === null ? null : Math.round(lead),
      deviation: read?.deviation.trim() ?? "",
      compliant: null,
      sourceText: unitPrice
        ? (lineWith(read!.unitPrice, item) ?? "").replace(/\t+/g, " | ").trim().slice(0, 500)
        : "",
    };
  });
  if (lines.every((line) => line.unitPrice === null)) return null;
  const currency = data.currency.trim().toUpperCase();
  return {
    currency: /^[A-Z]{3}$/.test(currency) ? currency : "",
    validUntil: /^\d{4}-\d\d-\d\d$/.test(data.validUntil) && Date.parse(data.validUntil) ? data.validUntil : null,
    deliveryTerms: data.deliveryTerms,
    paymentTerms: data.paymentTerms,
    freight: amount(data.freight),
    taxes: amount(data.taxes),
    exclusions: data.exclusions,
    sourceName: reply.files.map((file) => file.fileName).join(", ") || "Email text",
    lines,
  };
};
