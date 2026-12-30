import fs from "node:fs/promises";
import { officePlainText, pdfRowText, textIsUsable } from "./documentText.js";

/**
 * A document as numbered lines. The reader answers with line tags ("L12"), and
 * code looks up the page and the exact text, so evidence cannot be made up.
 */
export type DocumentLine = {
  text: string;
  page: number | null;
  /** Sheet name or other place when the format has no pages. */
  location: string;
};

export type DocumentLines = {
  ext: string;
  buffer: Buffer;
  /** Empty for scans and images. */
  lines: DocumentLine[];
  /** PDF pages without readable text, in a document that otherwise has text. */
  unreadablePages: number[];
};

export const extensionOf = (fileName: string) => {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot).toLowerCase();
};

const SHEET_HEADING = "# ";

const fromText = (text: string, place: string): DocumentLine[] => {
  let location = place;
  return text.split("\n").map((line) => {
    if (!place && line.startsWith(SHEET_HEADING)) {
      location = `Sheet ${line.slice(SHEET_HEADING.length)}`;
    }
    return { text: line, page: null, location };
  });
};

export const readDocumentLines = async (
  filePath: string,
  originalName: string,
  onPage?: (done: number, total: number) => Promise<void>,
): Promise<DocumentLines> => {
  const buffer = await fs.readFile(filePath);
  const ext = extensionOf(originalName) || extensionOf(filePath);
  const base = { ext, buffer, unreadablePages: [] };
  if (ext === ".txt") {
    return { ...base, lines: fromText(buffer.toString("utf8"), "Email body") };
  }
  if (ext !== ".pdf") {
    const text = await officePlainText(buffer, ext);
    return { ...base, lines: text.trim() ? fromText(text, "") : [] };
  }
  const { pages, text } = await pdfRowText(buffer, onPage);
  if (!textIsUsable(text)) return { ...base, lines: [] };
  return {
    ...base,
    lines: pages.flatMap((page, index) =>
      page
        ? page
            .split("\n")
            .map((line) => ({ text: line, page: index + 1, location: "" }))
        : [],
    ),
    unreadablePages: pages.flatMap((page, index) => (page ? [] : [index + 1])),
  };
};

/** Text sent to the reader: "[L12] ..." on every line that is not blank. */
export const taggedText = (lines: DocumentLine[]) =>
  lines
    .map((line, index) =>
      line.text.trim() ? `[L${index + 1}] ${line.text}` : "",
    )
    .join("\n");

export const LINE_TAG = /^\[L(\d+)\] /;
