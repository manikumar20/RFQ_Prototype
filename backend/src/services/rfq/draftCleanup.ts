import fs from "node:fs/promises";
import path from "node:path";
import {
  deleteExpiredDraftDocuments,
  deleteExpiredDraftLineItems,
} from "../../db/rfq/rfqDb.js";
import { rfqDocumentUploadRoot } from "../../middleware/rfqDocumentUpload.js";

const DRAFT_MAX_AGE_HOURS = 1;
const CLEANUP_EVERY_MS = DRAFT_MAX_AGE_HOURS * 60 * 60 * 1000;

const unlinkStoredFile = async (storedName: string) => {
  if (!storedName.trim()) return;
  try {
    await fs.unlink(path.join(rfqDocumentUploadRoot, storedName));
  } catch {
    // File may already be gone.
  }
};

export const purgeExpiredRfqDrafts = async () => {
  const lineCount = await deleteExpiredDraftLineItems(DRAFT_MAX_AGE_HOURS);
  const documents = await deleteExpiredDraftDocuments(DRAFT_MAX_AGE_HOURS);
  await Promise.all(
    documents.map((document) => unlinkStoredFile(document.storedName)),
  );
  if (lineCount || documents.length) {
    console.info(
      `Purged ${lineCount} draft line item(s) and ${documents.length} draft document(s).`,
    );
  }
};

export const startDraftCleanup = () => {
  console.info("Draft cleanup scheduled every 1 hour.");
  const timer = setInterval(() => {
    void purgeExpiredRfqDrafts().catch((error) => {
      console.error("Draft cleanup failed.", error);
    });
  }, CLEANUP_EVERY_MS);
  timer.unref();
  void purgeExpiredRfqDrafts().catch((error) => {
    console.error("Draft cleanup failed.", error);
  });
  return () => clearInterval(timer);
};
