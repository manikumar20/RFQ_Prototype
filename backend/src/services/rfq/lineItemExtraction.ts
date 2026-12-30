import type {
  ExtractedLineItem,
  LineManufacturerOption,
  RfqLineItemInput,
} from "../../types/rfq.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { env } from "../../config/env.js";
import {
  MAX_TEXT_CHARS,
  extractLineItemsWithClaude,
  preferProductName,
  type ReadItem,
} from "./claudeLineItemExtraction.js";
import { readDocumentLines, taggedText } from "./documentLines.js";
import {
  addTokenUsage,
  emptyTokenUsage,
  type ExtractionTokenUsage,
} from "./extractionTokens.js";
import { splitPdfParts } from "./documentText.js";
import {
  lineFieldValues,
  resolveSource,
  statedLineCount,
} from "./fieldEvidence.js";
import { withManufacturerOptions } from "./lineManufacturers.js";
import type { TemplateField } from "../../types/templates.js";
import { mergeExtraFields } from "../templates/extraFieldValues.js";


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

export type ExtractionReport = {
  /** Line count the document states itself; null when it does not. */
  statedLineCount: number | null;
  /** What a person should check, in plain words. */
  warnings: string[];
};

type Job = { buffer: Buffer; text: string; firstPage: number };

export const extractLineItemsFromFile = async (
  filePath: string,
  originalName: string,
  onBatch: (items: ExtractedLineItem[]) => Promise<void>,
  onProgress?: (percent: number) => Promise<void>,
  usage: ExtractionTokenUsage = emptyTokenUsage(),
  templateFields: TemplateField[] = [],
  rfqId: number | null = null,
): Promise<ExtractionReport> => {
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

  await report(0);
  const { ext, buffer, lines, unreadablePages } = await readDocumentLines(
    filePath,
    originalName,
    (done, total) => report((done / Math.max(total, 1)) * READ_SHARE),
  );
  await report(READ_SHARE);
  const jobs: Job[] =
    lines.length || ext !== ".pdf"
      ? chunkPlainText(
          taggedText(lines),
          chunkCharsFor(extraFields.length),
        ).map((text) => ({ buffer, text, firstPage: 1 }))
      : (await splitPdfParts(buffer)).map((part) => ({ ...part, text: "" }));

  const withSources = ({ item, sources }: ReadItem, job: Job): ExtractedLineItem => {
    const byKey = new Map(sources.map((source) => [source.key, source]));
    return {
      ...item,
      sources: Object.entries(lineFieldValues(item)).map(([key, value]) =>
        resolveSource(byKey.get(key), key, value, lines, job.firstPage),
      ),
    };
  };
  let rejected = 0;
  let unread = false;
  const workShare = 100 - READ_SHARE;
  const done = jobs.map(() => 0);
  const publish = async () => {
    const finished = done.reduce((sum, value) => sum + value, 0);
    await report(READ_SHARE + (finished / Math.max(jobs.length, 1)) * workShare);
  };

  let persistLock = Promise.resolve();
  // A failed save fails the document: losing lines silently is worse.
  const persistFor = (index: number, job: Job) => (items: ReadItem[]) => {
    const saved = persistLock.then(async () => {
      await onBatch(items.map((item) => withSources(item, job)));
      const rows = Math.max(1, lineCount(job.text));
      const step = job.text ? items.length / rows : 0.2;
      done[index] = Math.min(1, (done[index] ?? 0) + step);
      await publish();
    });
    persistLock = saved.catch(() => undefined);
    return saved;
  };

  const extractTextPiece = async (piece: Job, index: number, depth: number) => {
    const result = await extractLineItemsWithClaude({
      buffer: piece.buffer,
      originalName,
      ext,
      officeText: piece.text,
      onBatch: persistFor(index, piece),
      extraFields,
      rfqId,
    });
    addTokenUsage(usage, result.usage);
    rejected += result.rejected;
    if (!result.truncated) return;
    if (depth >= MAX_SPLIT_DEPTH) {
      unread = true;
      return;
    }
    const tail = tailAfterLastItem(piece.text, result.items);
    if (
      tail.length > MIN_PIECE_CHARS &&
      tail.length < piece.text.length - TAIL_MARGIN_CHARS
    ) {
      await extractTextPiece({ ...piece, text: tail }, index, depth + 1);
      return;
    }
    if (result.items.length === 0 && piece.text.length > HALVE_ABOVE_CHARS) {
      const mid = snapBack(piece.text, Math.floor(piece.text.length / 2));
      if (mid > MIN_PIECE_CHARS && mid < piece.text.length - MIN_PIECE_CHARS) {
        await extractTextPiece(
          { ...piece, text: piece.text.slice(0, mid) },
          index,
          depth + 1,
        );
        await extractTextPiece(
          { ...piece, text: piece.text.slice(mid) },
          index,
          depth + 1,
        );
        return;
      }
    }
    unread = true;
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
  const stated = statedLineCount(lines);
  return {
    statedLineCount: stated,
    warnings: [
      ...(unread
        ? ["The answer was cut off, so some lines may be missing."]
        : []),
      ...(rejected
        ? [`${rejected} row(s) were left out because they could not be read.`]
        : []),
      ...(unreadablePages.length
        ? [
            `Page(s) ${unreadablePages.join(", ")} have no readable text and were not read.`,
          ]
        : []),
    ],
  };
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
