import { withTransaction } from "../../db/_shared/index.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import {
  countOpenTriage,
  findReplyFile,

  insertReply,
  insertReplyFiles,
  insertTriage,
  isMessageKnown,
  listOpenTriage,
  listReplyTargets,
  lockTriage,
  numberReplyFiles,
  refreshSuperseded,
  setReplySummary,
  settleTriage,
  type ReplyTarget,
} from "../../db/mail/replyDb.js";
import { noteRfqActivity } from "../../db/rfq/activityDb.js";
import { findRfqById } from "../../db/rfq/rfqDb.js";
import type { AuthUser } from "../../types/auth.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../../types/audit.js";
import type { InboxFacts, IntakeAttachment, SavedReplyFile } from "../../types/mail.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { isAdminRole } from "../auth/authConstants.js";
import {
  attachmentProblem,
  sha256,
  storedFilePath,
  storeFile,
  unlinkStoredFile,
} from "../rfq/documentFiles.js";
import { addQuoteFromReply } from "../quotes/quoteService.js";
import { extensionOf } from "../rfq/documentLines.js";
import { RFQ_ACTIVITY_TYPES } from "../rfq/rfqConstants.js";
import { summarizeSupplierReply } from "./enquiryReplyAi.js";
import type { InboxMessage } from "./microsoftGraph.js";

/** Mail providers anyone can use; the domain says nothing about the sender. */
const PUBLIC_MAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com",
  "yahoo.com", "icloud.com", "aol.com", "proton.me", "protonmail.com",
]);

const norm = (value: string) => value.trim().toLowerCase();
const domainOf = (email: string) => norm(email).split("@")[1] ?? "";

const enquiryIdsIn = (text: string) =>
  new Set([...text.matchAll(/#E(\d+)\b/gi)].map((match) => Number(match[1])));
const rfqNumbersIn = (text: string) =>
  new Set([...text.matchAll(/\bRFQ-\d+\b/gi)].map((match) => match[0].toUpperCase()));

export type Placement =
  | { kind: "LINK"; target: ReplyTarget }
  | { kind: "TRIAGE"; reason: string; candidates: ReplyTarget[] }
  /** Ordinary mail that has nothing to do with an enquiry. */
  | { kind: "IGNORE" };

/**
 * Where a message belongs. It is linked only when the sender is the supplier
 * we wrote to and exactly one enquiry fits; every other possible reply goes to
 * a person.
 */
export const placeMessage = (
  message: Pick<InboxMessage, "fromEmail" | "subject" | "bodyText" | "conversationId">,
  targets: ReplyTarget[],
): Placement => {
  const text = `${message.subject}\n${message.bodyText}`;
  const ids = enquiryIdsIn(message.subject);
  const bodyIds = enquiryIdsIn(message.bodyText);
  const rfqs = rfqNumbersIn(text);
  const from = norm(message.fromEmail);
  const domain = domainOf(from);

  const mentioned = targets.filter(
    (target) =>
      (message.conversationId && target.conversationId === message.conversationId) ||
      ids.has(target.enquiryId) ||
      bodyIds.has(target.enquiryId) ||
      rfqs.has(target.internalId.toUpperCase()),
  );
  const fromSupplier = targets.filter((target) => norm(target.toEmail) === from);
  const sameCompany = targets.filter(
    (target) =>
      domain && !PUBLIC_MAIL_DOMAINS.has(domain) && domainOf(target.toEmail) === domain,
  );
  if (!mentioned.length && !fromSupplier.length && !sameCompany.length) return { kind: "IGNORE" };

  // Strongest sign first; the subject keeps our number on a normal reply.
  const signs: ((target: ReplyTarget) => boolean)[] = [
    (target) => ids.has(target.enquiryId),
    (target) => Boolean(message.conversationId) && target.conversationId === message.conversationId,
    (target) => bodyIds.has(target.enquiryId),
    (target) => rfqs.has(target.internalId.toUpperCase()),
  ];
  for (const sign of signs) {
    const matches = fromSupplier.filter(sign);
    if (matches.length === 1) return { kind: "LINK", target: matches[0]! };
    if (matches.length > 1) {
      return {
        kind: "TRIAGE",
        reason: "It names more than one enquiry.",
        candidates: matches,
      };
    }
  }
  if (fromSupplier.length) {
    return {
      kind: "TRIAGE",
      reason: "It comes from a supplier but does not say which enquiry it answers.",
      candidates: fromSupplier,
    };
  }
  return {
    kind: "TRIAGE",
    reason: mentioned.length
      ? "It names an enquiry but comes from an address we did not write to."
      : "It comes from a supplier's company but from another address, and names no enquiry.",
    candidates: mentioned.length ? mentioned : sameCompany,
  };
};

const saveFiles = async (files: IntakeAttachment[]): Promise<SavedReplyFile[]> => {
  const saved: SavedReplyFile[] = [];
  for (const file of files) {
    const name = file.name || "attachment";
    const note = attachmentProblem(name, file.content);
    saved.push({
      fileName: name.slice(0, 300),
      contentType: file.contentType,
      size: file.content.length,
      hash: sha256(file.content),
      storedName: note ? "" : await storeFile(file.content, extensionOf(name)),
      note,
    });
  }
  return saved;
};

const afterReplySaved = async (
  replyId: number,
  target: ReplyTarget,
  message: InboxFacts,
  userId: number | null,
) => {
  await numberReplyFiles(target.enquiryId);
  await refreshSuperseded(target.enquiryId);
  await recordAudit({
    actorId: userId,
    action: AUDIT_ACTIONS.REPLY_LINKED,
    entityType: AUDIT_ENTITIES.REPLY,
    entityId: replyId,
    rfqId: target.rfqId,
    data: { enquiryId: target.enquiryId, fromEmail: message.fromEmail, messageId: message.id },
  });
  await noteRfqActivity(
    target.rfqId,
    RFQ_ACTIVITY_TYPES.ENQUIRY_REPLY_RECEIVED,
    message.fromEmail,
    userId,
  );
};

/** Best effort: without them the reply is still a complete record. */
const addSummaryAndQuote = async (replyId: number, target: ReplyTarget, message: InboxFacts) => {
  try {
    await addQuoteFromReply(target.rfqId, target.enquiryId, replyId);
  } catch (error) {
    console.error("The quote in a supplier reply could not be read.", error);
  }
  try {
    const summary = await summarizeSupplierReply({
      supplierName: target.supplierName,
      subject: message.subject,
      bodyText: message.bodyText,
      rfqId: target.rfqId,
    });
    if (summary) await setReplySummary(replyId, summary);
  } catch (error) {
    console.error("Supplier reply summary failed.", error);
  }
};

/** Stores one message as a reply or in triage; false when there was nothing to do. */
export const takeInMessage = async (
  userId: number,
  message: InboxMessage,
  loadFiles: () => Promise<IntakeAttachment[]>,
): Promise<boolean> => {
  if (await isMessageKnown(message.id)) return false;
  const placement = placeMessage(message, await listReplyTargets(userId));
  if (placement.kind === "IGNORE") return false;
  const files = await saveFiles(await loadFiles());
  const discard = async () => {
    for (const file of files) {
      if (file.storedName) await unlinkStoredFile(storedFilePath(file.storedName));
    }
  };
  let replyId: number | undefined;
  try {
    const stored = await withTransaction(async () => {
      if (placement.kind === "LINK") {
        replyId = await insertReply(placement.target.enquiryId, message, null);
        if (!replyId) return false;
        await insertReplyFiles({ replyId }, files);
        await afterReplySaved(replyId, placement.target, message, null);
        return true;
      }
      const triageId = await insertTriage(
        userId,
        message,
        placement.reason,
        placement.candidates.map((target) => target.enquiryId),
      );
      if (!triageId) return false;
      await insertReplyFiles({ triageId }, files);
      await recordAudit({
        actorId: null,
        action: AUDIT_ACTIONS.REPLY_TRIAGED,
        entityType: AUDIT_ENTITIES.REPLY,
        entityId: `triage:${triageId}`,
        data: { fromEmail: message.fromEmail, reason: placement.reason, messageId: message.id },
      });
      return true;
    });
    if (!stored) await discard();
    if (stored && replyId && placement.kind === "LINK") {
      await addSummaryAndQuote(replyId, placement.target, message);
    }
    return stored;
  } catch (error) {
    await discard();
    throw error;
  }
};

const mayUse = (user: AuthUser, mailboxOwnerId: number) =>
  isAdminRole(user.role) || user.sub === mailboxOwnerId;

export const triageScope = (user: AuthUser) => (isAdminRole(user.role) ? null : user.sub);

export const listTriage = async (user: AuthUser) => {
  const items = await listOpenTriage(triageScope(user));
  const targetsByUser = new Map<number, ReplyTarget[]>();
  for (const { userId } of items) {
    if (!targetsByUser.has(userId)) targetsByUser.set(userId, await listReplyTargets(userId));
  }
  return items.map(({ candidateEnquiryIds, ...item }) => ({
    ...item,
    // Likely ones first.
    enquiries: (targetsByUser.get(item.userId) ?? [])
      .map(({ enquiryId, rfqId, internalId, supplierName, toEmail }) => ({
        enquiryId,
        rfqId,
        internalId,
        supplierName,
        toEmail,
        suggested: candidateEnquiryIds.includes(enquiryId),
      }))
      .sort((a, b) => Number(b.suggested) - Number(a.suggested) || b.enquiryId - a.enquiryId),
  }));
};

export const countTriage = (user: AuthUser) => countOpenTriage(triageScope(user));

const requireOpenTriage = async (id: number, user: AuthUser) => {
  const item = await lockTriage(id);
  if (!item || !mayUse(user, item.userId)) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Reply not found.", { code: "REPLY_NOT_FOUND" });
  }
  if (item.status !== "OPEN") {
    throw AppError(HTTP_STATUS.CONFLICT, "Someone already dealt with this reply.", {
      code: "REPLY_SETTLED",
    });
  }
  return item;
};

export const linkTriage = async (id: number, enquiryId: number, user: AuthUser) => {
  const saved = await withTransaction(async () => {
    const item = await requireOpenTriage(id, user);
    const target = (await listReplyTargets(item.userId)).find(
      (row) => row.enquiryId === enquiryId,
    );
    if (!target) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        "Choose an enquiry that was sent from this mailbox.",
        { code: "ENQUIRY_NOT_FOUND" },
      );
    }
    const message = { ...item, id: item.messageId };
    const replyId = await insertReply(enquiryId, message, user.sub);
    if (!replyId) throw new Error(`Message of triage item ${id} is already a reply.`);
    await settleTriage(id, { status: "LINKED", replyId, note: "", userId: user.sub });
    await afterReplySaved(replyId, target, message, user.sub);
    return { replyId, target, message };
  });
  await addSummaryAndQuote(saved.replyId, saved.target, saved.message);
};

export const dismissTriage = (id: number, reason: string, user: AuthUser) =>
  withTransaction(async () => {
    await requireOpenTriage(id, user);
    await settleTriage(id, { status: "DISMISSED", note: reason, userId: user.sub });
    await recordAudit({
      actorId: user.sub,
      action: AUDIT_ACTIONS.REPLY_DISMISSED,
      entityType: AUDIT_ENTITIES.REPLY,
      entityId: `triage:${id}`,
      data: { reason },
    });
  });

export const getReplyFile = async (id: number, user: AuthUser) => {
  const file = await findReplyFile(id);
  const rfq = file?.rfqId ? await findRfqById(file.rfqId) : undefined;
  const allowed =
    isAdminRole(user.role) ||
    rfq?.assignedUserId === user.sub ||
    file?.triageUserId === user.sub;
  if (!file?.storedName || !allowed) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "File not found.", { code: "FILE_NOT_FOUND" });
  }
  return { fileName: file.fileName, path: storedFilePath(file.storedName) };
};
