import fs from "node:fs/promises";
import type {
  LineManufacturerOption,
  RfqLineItemInput,
} from "../../types/rfq.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { env } from "../../config/env.js";
import { MAX_TEXT_CHARS, extractLineItemsWithClaude, preferProductName } from "./claudeLineItemExtraction.js";
import {
  addTokenUsage,
  emptyTokenUsage,
  type ExtractionTokenUsage,
} from "./extractionTokens.js";
import {
  officePlainText,
  pdfRowText,
  splitPdfParts,
  textIsUsable,
} from "./documentText.js";
import { withManufacturerOptions } from "./lineManufacturers.js";
import type { TemplateField } from "../../types/templates.js";
import { mergeExtraFields } from "../templates/extraFieldValues.js";

const extensionOf = (fileName: string) => {
  const dot = fileName.lastIndexOf(".");
  if (dot < 0) return "";
  return fileName.slice(dot).toLowerCase();
};

const READ_SHARE = 20;

const CHUNK_CHARS = 24_000;
const CHUNK_OVERLAP = 2_500;
const CHUNK_PREAMBLE = 1_500;
const CHUNK_CONCURRENCY = 3;
const MIN_CHUNK_BUDGET = 1_000;
/** Templates with up to this many extra fields use medium chunks. */
const FEW_EXTRA_FIELDS = 8;
const MEDIUM_CHUNK_CHARS = 16_000;
const SMALL_CHUNK_CHARS = 12_000;
/** Truncated replies: re-read the unread tail or halves, this many times deep. */
const MAX_SPLIT_DEPTH = 4;
const MIN_PIECE_CHARS = 200;
const TAIL_MARGIN_CHARS = 50;
const HALVE_ABOVE_CHARS = 8_000;
/** Progress stays below 100 until the document is finished. */
const MAX_RUNNING_PERCENT = 99;

const snapBack = (text: string, index: number) => {
  if (index >= text.length) return text.length;
  const newline = text.lastIndexOf("\n", index);
  return newline > 0 ? newline + 1 : index;
};

const snapForward = (text: string, index: number) => {
  if (index <= 0) return 0;
  if (index >= text.length) return text.length;
  const newline = text.indexOf("\n", index);
  return newline === -1 ? text.length : newline + 1;
};

export const chunkPlainText = (
  text: string,
  maxChars = CHUNK_CHARS,
): string[] => {
  const limit = Math.min(maxChars, MAX_TEXT_CHARS);
  if (text.length <= limit) return [text];
  const preamble = text.slice(0, Math.min(CHUNK_PREAMBLE, limit));
  const header = `${preamble}\n`;
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    const isFirst = chunks.length === 0;
    const budget = isFirst ? limit : Math.max(MIN_CHUNK_BUDGET, limit - header.length);
    let end = Math.min(text.length, start + budget);
    if (end < text.length) {
      const snapped = snapBack(text, end);
      if (snapped > start) end = snapped;
    }
    const body = text.slice(start, end);
    chunks.push(isFirst ? body : `${header}${body}`);
    if (end >= text.length) break;
    const next = snapForward(text, end - CHUNK_OVERLAP);
    start = next > start ? next : end;
  }
  return chunks;
};

const tailAfterLastItem = (text: string, items: RfqLineItemInput[]) => {
  const token = [...items]
    .reverse()
    .map((item) => item.customerItemNumber.trim())
    .find((value) => value.length > 0);
  if (!token) return "";
  const at = text.lastIndexOf(`${token}\t`);
  if (at < 0) return "";
  const nextLine = text.indexOf("\n", at);
  if (nextLine < 0 || nextLine + 1 >= text.length) return "";
  return text.slice(nextLine + 1);
};

const runPool = async (
  items: string[],
  limit: number,
  worker: (item: string) => Promise<void>,
) => {
  let index = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (index < items.length) {
        const current = index;
        index += 1;
        const item = items[current];
        if (item === undefined) return;
        await worker(item);
      }
    },
  );
  await Promise.all(workers);
};

const lineCount = (text: string) =>
  text.split("\n").filter((line) => line.trim()).length;

/** More template fields means more output per item, so use smaller chunks. */
const chunkCharsFor = (extraFieldCount: number) => {
  if (extraFieldCount === 0) return CHUNK_CHARS;
  return extraFieldCount <= FEW_EXTRA_FIELDS
    ? MEDIUM_CHUNK_CHARS
    : SMALL_CHUNK_CHARS;
};

export const extractLineItemsFromFile = async (
  filePath: string,
  originalName: string,
  onBatch: (items: RfqLineItemInput[]) => Promise<void>,
  onProgress?: (percent: number) => Promise<void>,
  usage: ExtractionTokenUsage = emptyTokenUsage(),
  templateFields: TemplateField[] = [],
): Promise<ExtractionTokenUsage> => {
  const extraFields = templateFields.filter((field) => !field.isDefault);
  if (!env.anthropicApiKey) {
    throw AppError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      "AI API key is not configured.",
      { code: "CLAUDE_NOT_CONFIGURED" },
    );
  }

  const report = async (percent: number) => {
    if (!onProgress) return;
    const shown =
      percent <= 0
        ? 0
        : Math.min(MAX_RUNNING_PERCENT, Math.max(1, Math.ceil(percent)));
    await onProgress(shown);
  };

  const buffer = await fs.readFile(filePath);
  const ext = extensionOf(originalName) || extensionOf(filePath);
  await report(0);
  const officeText =
    ext === ".txt"
      ? buffer.toString("utf8")
      : ext === ".pdf"
        ? (
            await pdfRowText(buffer, async (done, total) => {
              await report((done / Math.max(total, 1)) * READ_SHARE);
            })
          ).text
        : await officePlainText(buffer, ext);
  if (ext !== ".pdf") await report(READ_SHARE);
  const sendText = ext !== ".pdf" || textIsUsable(officeText);
  const jobs = sendText
    ? chunkPlainText(officeText, chunkCharsFor(extraFields.length)).map(
        (text) => ({ buffer, text }),
      )
    : (await splitPdfParts(buffer)).map((part) => ({
        buffer: part,
        text: "",
      }));
  const workShare = 100 - READ_SHARE;
  const done = jobs.map(() => 0);
  const publish = async () => {
    const finished = done.reduce((sum, value) => sum + value, 0);
    await report(READ_SHARE + (finished / Math.max(jobs.length, 1)) * workShare);
  };

  let persistLock = Promise.resolve();
  const persistFor = (index: number) => (items: RfqLineItemInput[]) => {
    persistLock = persistLock
      .then(async () => {
        await onBatch(items);
        const rows = Math.max(1, lineCount(jobs[index]?.text ?? ""));
        const step = jobs[index]?.text ? items.length / rows : 0.2;
        done[index] = Math.min(1, (done[index] ?? 0) + step);
        await publish();
      })
      .catch((error) => {
        console.error("Failed to persist extracted line items.", error);
      });
    return persistLock;
  };

  const extractTextPiece = async (
    piece: { buffer: Buffer; text: string },
    index: number,
    depth: number,
  ) => {
    const result = await extractLineItemsWithClaude({
      buffer: piece.buffer,
      originalName,
      ext,
      officeText: piece.text,
      onBatch: persistFor(index),
      extraFields,
    });
    addTokenUsage(usage, result.usage);
    if (result.stopReason !== "max_tokens" || depth >= MAX_SPLIT_DEPTH) return;
    const tail = tailAfterLastItem(piece.text, result.items);
    if (
      tail.length > MIN_PIECE_CHARS &&
      tail.length < piece.text.length - TAIL_MARGIN_CHARS
    ) {
      await extractTextPiece(
        { buffer: piece.buffer, text: tail },
        index,
        depth + 1,
      );
      return;
    }
    if (result.items.length === 0 && piece.text.length > HALVE_ABOVE_CHARS) {
      const mid = snapBack(piece.text, Math.floor(piece.text.length / 2));
      if (mid <= MIN_PIECE_CHARS || mid >= piece.text.length - MIN_PIECE_CHARS) {
        return;
      }
      await extractTextPiece(
        { buffer: piece.buffer, text: piece.text.slice(0, mid) },
        index,
        depth + 1,
      );
      await extractTextPiece(
        { buffer: piece.buffer, text: piece.text.slice(mid) },
        index,
        depth + 1,
      );
    }
  };

  await publish();
  await runPool(
    jobs.map((_, index) => String(index)),
    CHUNK_CONCURRENCY,
    async (indexText) => {
      const index = Number(indexText);
      const job = jobs[index];
      if (!job) return;
      done[index] = Math.max(done[index] ?? 0, 0.08);
      await publish();
      await extractTextPiece(job, index, 0);
      done[index] = 1;
      await publish();
    },
  );
  await persistLock;
  return usage;
};

export const lineItemDedupeKey = (item: {
  customerItemNumber: string;
  description: string;
  manufacturer: string;
  partNumber: string;
}) =>
  [
    item.customerItemNumber,
    item.description,
    item.manufacturer,
    item.partNumber,
  ]
    .map((value) => value.trim().toLowerCase())
    .join("|");

export const lineItemMatchKey = (item: {
  customerItemNumber: string;
  description: string;
  manufacturer: string;
  partNumber: string;
}) => {
  const itemNo = item.customerItemNumber.trim().toLowerCase();
  if (itemNo) return `no:${itemNo}`;
  return `row:${lineItemDedupeKey(item)}`;
};

const mergeManufacturers = (
  base: LineManufacturerOption[] | undefined,
  extra: LineManufacturerOption[] | undefined,
) => {
  const merged: LineManufacturerOption[] = [];
  const seen = new Set<string>();
  for (const option of [...(base ?? []), ...(extra ?? [])]) {
    const name = option.name.trim();
    const partNumber = option.partNumber.trim();
    if (!name && !partNumber) continue;
    const key = `${name.toLowerCase()}|${partNumber.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ name, partNumber });
  }
  return merged;
};

export const mergeLineItemFields = (
  base: RfqLineItemInput,
  extra: RfqLineItemInput,
): RfqLineItemInput =>
  withManufacturerOptions({
    customerItemNumber: extra.customerItemNumber || base.customerItemNumber,
    description:
      base.description.length >= extra.description.length
        ? base.description
        : extra.description,
    productName: preferProductName(base.productName, extra.productName),
    manufacturers: mergeManufacturers(base.manufacturers, extra.manufacturers),
    manufacturer: extra.manufacturer || base.manufacturer,
    partNumber: extra.partNumber || base.partNumber,
    quantity: extra.quantity || base.quantity,
    unitOfMeasure: extra.unitOfMeasure || base.unitOfMeasure,
    currency: base.currency || extra.currency,
    technicalSpecification:
      extra.technicalSpecification || base.technicalSpecification,
    ...(base.extraFields || extra.extraFields
      ? { extraFields: mergeExtraFields(base.extraFields, extra.extraFields) }
      : {}),
  });
