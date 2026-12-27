import { env } from "../../config/env.js";
import {
  insertEnquiryReply,
  listMicrosoftAccounts,
  listSentEnquiriesForUser,
  updateLastInboxSync,
} from "../../db/mail/mailDb.js";
import { findSupplierById } from "../../db/suppliers/supplierDb.js";
import { listEnquiriesForRfq } from "../../db/rfq/supplierMatchDb.js";
import { accessTokenForUser } from "./mailService.js";
import { summarizeSupplierReply } from "./enquiryReplyAi.js";
import { graphListInbox, toInboxMessage } from "./microsoftGraph.js";

// Re-read a minute before the last sync; mail can land late.
const SYNC_OVERLAP_MS = 60_000;

const sameAddress = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

const enquiryIdsIn = (text: string) =>
  [...text.matchAll(/#E(\d+)\b/gi)].flatMap((match) => {
    const id = Number(match[1]);
    return Number.isInteger(id) && id > 0 ? [id] : [];
  });

const rfqIdsIn = (text: string) =>
  [...text.matchAll(/\bRFQ-\d+\b/gi)].map((match) => match[0].toUpperCase());

export const ingestInboxForUser = async (userId: number) => {
  const account = await accessTokenForUser(userId);
  const sent = await listSentEnquiriesForUser(userId);
  if (!sent.length) {
    await updateLastInboxSync(userId, new Date().toISOString());
    return 0;
  }
  const since = account.lastInboxSyncAt
    ? new Date(Date.parse(account.lastInboxSyncAt) - SYNC_OVERLAP_MS).toISOString()
    : null;
  const messages = await graphListInbox(account.accessToken, since);
  let stored = 0;

  for (const raw of messages) {
    const message = toInboxMessage(raw);
    if (!message) continue;
    if (sameAddress(message.fromEmail, account.email)) continue;

    const trackedText = `${message.subject}\n${message.bodyText}`;
    const enquiryIds = enquiryIdsIn(trackedText);
    const rfqTokens = rfqIdsIn(trackedText);
    const fromSupplier = sent.filter(
      (enquiry) =>
        enquiry.toEmail && sameAddress(enquiry.toEmail, message.fromEmail),
    );
    const byEnquiryId = fromSupplier.filter((enquiry) =>
      enquiryIds.includes(enquiry.id),
    );
    const matches = byEnquiryId.length
      ? byEnquiryId
      : fromSupplier.filter((enquiry) =>
          rfqTokens.includes(enquiry.internalId.toUpperCase()),
        );
    if (!matches.length) continue;

    for (const match of matches) {
      const packs = await listEnquiriesForRfq(match.rfqId);
      const enquiry = packs.find((pack) => pack.id === match.id);
      const supplier = enquiry
        ? await findSupplierById(enquiry.supplierId)
        : undefined;
      let summary = "";
      try {
        summary = await summarizeSupplierReply({
          supplierName: supplier?.name || enquiry?.supplierName || "",
          subject: message.subject,
          bodyText: message.bodyText,
        });
      } catch (error) {
        console.error("Supplier reply summary failed.", error);
      }

      const inserted = await insertEnquiryReply({
        enquiryId: match.id,
        graphMessageId: message.id,
        fromEmail: message.fromEmail,
        subject: message.subject,
        bodyText: message.bodyText,
        aiSummary: summary,
        receivedAt: message.receivedAt,
      });
      if (inserted) stored += 1;
    }
  }

  await updateLastInboxSync(userId, new Date().toISOString());
  return stored;
};

export const ingestAllInboxes = async () => {
  const accounts = await listMicrosoftAccounts();
  let stored = 0;
  for (const account of accounts) {
    try {
      stored += await ingestInboxForUser(account.userId);
    } catch (error) {
      console.error(`Inbox ingest failed for user ${account.userId}.`, error);
    }
  }
  if (stored) {
    console.info(`Stored ${stored} supplier enquiry reply(ies).`);
  }
};

export const startMailPoller = () => {
  if (!env.microsoftClientId) {
    console.info("Microsoft mail poller idle — client id not configured.");
    return () => undefined;
  }
  console.info(
    `Microsoft inbox poller scheduled every ${Math.round(env.mailPollMs / 1000)}s.`,
  );
  const timer = setInterval(() => {
    void ingestAllInboxes().catch((error) => {
      console.error("Inbox poller failed.", error);
    });
  }, env.mailPollMs);
  timer.unref();
  void ingestAllInboxes().catch((error) => {
    console.error("Inbox poller failed.", error);
  });
  return () => clearInterval(timer);
};
