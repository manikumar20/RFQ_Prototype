import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  MAX_FILE_BYTES,
  rfqDocumentUploadRoot,
  UPLOAD_EXTENSIONS,
} from "../../middleware/rfqDocumentUpload.js";
import { extensionOf } from "./documentLines.js";

export const sha256 = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");

export const fileSha256 = async (filePath: string) => {
  try {
    return sha256(await fs.readFile(filePath));
  } catch {
    return "";
  }
};

export const storedFilePath = (storedName: string) =>
  path.join(rfqDocumentUploadRoot, storedName);

/** Saves bytes under a new name that never uses the sender's file name. */
export const storeFile = async (content: Buffer, extension: string) => {
  await fs.mkdir(rfqDocumentUploadRoot, { recursive: true });
  const storedName = `${randomUUID()}${extension}`;
  await fs.writeFile(storedFilePath(storedName), content);
  return storedName;
};

export const unlinkStoredFile = async (filePath: string) => {
  try {
    await fs.unlink(filePath);
  } catch {
    // File may already be gone.
  }
};

const MEGABYTE = 1024 * 1024;

/** Why an email attachment is not saved as a document; "" when it is fine. */
export const attachmentProblem = (name: string, content: Buffer): string => {
  if (!UPLOAD_EXTENSIONS.includes(extensionOf(name))) {
    return "This file type is not read as an RFQ document.";
  }
  if (!content.length) return "The file is empty.";
  if (content.length > MAX_FILE_BYTES) {
    return `The file is larger than ${MAX_FILE_BYTES / MEGABYTE} MB.`;
  }
  const start = content.subarray(0, 1024).toString("latin1");
  if (start.startsWith("MZ")) return "The file is a program, not a document.";
  if (extensionOf(name) === ".pdf" && !start.includes("%PDF-")) {
    return "The file is not a real PDF.";
  }
  return "";
};
