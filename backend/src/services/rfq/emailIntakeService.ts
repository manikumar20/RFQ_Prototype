import { withTransaction } from "../../db/_shared/index.js";
import { linkAiCallToRfq } from "../../db/ai/aiCallDb.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import { insertRfqDocument } from "../../db/rfq/rfqDb.js";
import {
  findRfqIdByReference,
  insertSourceSnapshot,
} from "../../db/rfq/snapshotDb.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../../types/audit.js";
import type { FieldSource } from "../../types/evidence.js";
import type { IntakeMessage, IntakeMessageSource } from "../../types/mail.js";
import type {
  EmailRfqInput,
  RfqDocument,
  SourceAttachment,
} from "../../types/rfq.js";
import {
  attachmentProblem,
  sha256,
  storedFilePath,
  storeFile,
  unlinkStoredFile,
} from "./documentFiles.js";
import { extensionOf } from "./documentLines.js";
import {
  DOCUMENT_EXTRACTION_STATUSES,
  documentTypeFromFile,
  RFQ_SOURCES,
} from "./rfqConstants.js";
import {
  auditDocument,
  EMAIL_BODY_DOCUMENT,
  ensureEmailRfq,
  ensureRfqTemplate,
  recordEmailHeader,
  startExtraction,
} from "./rfqService.js";

type StoredFile = {
  fileName: string;
  storedName: string;
  mimeType: string;
  documentType: string;
  hash: string;
};

const storeAttachments = async (source: IntakeMessageSource) => {
  const files: StoredFile[] = [];
  const attachments: SourceAttachment[] = [];
  for (const { name, contentType, content } of source.attachments) {
    const note = attachmentProblem(name, content);
    const hash = sha256(content);
    attachments.push({
      name,
      contentType,
      size: content.length,
      hash,
      saved: !note,
      note,
    });
    if (note) continue;
    files.push({
      fileName: name,
      storedName: await storeFile(content, extensionOf(name)),
      mimeType: contentType,
      documentType: documentTypeFromFile(name, contentType),
      hash,
    });
  }
  return { files, attachments };
};

const storeBody = async (bodyText: string): Promise<StoredFile[]> => {
  if (!bodyText.trim()) return [];
  const content = Buffer.from(bodyText, "utf8");
  return [
    {
      ...EMAIL_BODY_DOCUMENT,
      storedName: await storeFile(content, ".txt"),
      hash: sha256(content),
    },
  ];
};

export type RecordedEmail = { created: boolean; rfqId: number; note: string };

/**
 * Turns one email into exactly one case. The RFQ, its source record, its
 * documents and `onRecorded` are saved together or not at all, so a retry
 * after a failure starts clean. A later email for a known RFQ is linked to it
 * as a follow-up: its files are kept, but not read until a user asks.
 */
export const recordRfqEmail = async (input: {
  provider: string;
  message: IntakeMessage;
  source: IntakeMessageSource;
  header: Omit<EmailRfqInput, "emailSubject" | "emailReceivedAt">;
  headerSources: FieldSource[];
  aiCallId: number | null;
  onRecorded: (result: RecordedEmail) => Promise<void>;
}): Promise<RecordedEmail> => {
  const { provider, message, source } = input;
  const known = await findRfqIdByReference(
    RFQ_SOURCES.EMAIL,
    provider,
    message.id,
  );
  if (known) {
    const result = {
      created: false,
      rfqId: known,
      note: "This email was already recorded on the RFQ.",
    };
    await input.onRecorded(result);
    return result;
  }

  const { files, attachments } = await storeAttachments(source);
  const body = files.length ? [] : await storeBody(message.bodyText);
  const rawStoredName = await storeFile(source.raw, ".eml");
  const stored = [
    ...[...files, ...body].map((file) => file.storedName),
    rawStoredName,
  ];

  try {
    const saved = await withTransaction(async () => {
      const { created, rfq } = await ensureEmailRfq({
        ...input.header,
        emailSubject: message.subject,
        emailReceivedAt: message.receivedAt,
      });
      const snapshotId = await insertSourceSnapshot({
        rfqId: rfq.id,
        relation: created ? "ORIGINAL" : "FOLLOW_UP",
        source: RFQ_SOURCES.EMAIL,
        provider,
        rawReference: message.id,
        rawStoredName,
        hash: sha256(source.raw),
        subject: message.subject,
        fromAddress: message.fromEmail,
        bodyText: message.bodyText,
        bodyHash: sha256(message.bodyText),
        attachments,
        receivedAt: message.receivedAt,
      });
      await recordAudit({
        actorId: null,
        action: created
          ? AUDIT_ACTIONS.RFQ_SOURCE_CAPTURED
          : AUDIT_ACTIONS.RFQ_FOLLOW_UP_LINKED,
        entityType: AUDIT_ENTITIES.RFQ,
        entityId: rfq.id,
        rfqId: rfq.id,
        data: { snapshotId, subject: message.subject, from: message.fromEmail },
      });
      const documents: RfqDocument[] = [];
      // The body of a follow-up stays readable in its source record.
      for (const file of created ? [...files, ...body] : files) {
        const document = await insertRfqDocument({
          rfqId: rfq.id,
          fileName: file.fileName,
          storedName: file.storedName,
          mimeType: file.mimeType,
          documentType: file.documentType,
          uploadedBy: null,
          sourceSnapshotId: snapshotId,
          fileHash: file.hash,
          extractionStatus: created
            ? DOCUMENT_EXTRACTION_STATUSES.RUNNING
            : DOCUMENT_EXTRACTION_STATUSES.NOT_STARTED,
        });
        await auditDocument(document, AUDIT_ACTIONS.DOCUMENT_ADDED, null);
        documents.push(document);
      }
      if (created) {
        await ensureRfqTemplate(rfq);
        await recordEmailHeader(rfq, input.headerSources);
      }
      if (input.aiCallId) await linkAiCallToRfq(input.aiCallId, rfq.id);
      const skipped = attachments.filter((file) => !file.saved);
      const result: RecordedEmail = {
        created,
        rfqId: rfq.id,
        note: [
          created
            ? ""
            : `Linked to ${rfq.internalId} as a follow-up. ${files.length} file(s) kept, not read.`,
          skipped.length
            ? `Not saved: ${skipped.map((file) => `${file.name} (${file.note})`).join(" ")}`
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      };
      await input.onRecorded(result);
      return { result, documents };
    });
    if (!saved.result.created) {
      await Promise.all(
        body.map((file) => unlinkStoredFile(storedFilePath(file.storedName))),
      );
    } else if (saved.documents.length) {
      await startExtraction(saved.result.rfqId, saved.documents, null);
    }
    return saved.result;
  } catch (error) {
    await Promise.all(
      stored.map((name) => unlinkStoredFile(storedFilePath(name))),
    );
    throw error;
  }
};
