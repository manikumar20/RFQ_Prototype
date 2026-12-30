import { env } from "../../config/env.js";
import { listMicrosoftAccounts, updateLastInboxSync } from "../../db/mail/mailDb.js";
import { listReplyTargets } from "../../db/mail/replyDb.js";
import { accessTokenForUser } from "./mailService.js";
import { graphListInbox, graphMessageFiles, toInboxMessage } from "./microsoftGraph.js";
import { takeInMessage } from "./replyService.js";

// Re-read a little before the last sync; mail can land late.
const SYNC_OVERLAP_MS = 10 * 60_000;

const sameAddress = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

/** Reads new mail of one user and stores every possible supplier reply. */
export const ingestInboxForUser = async (userId: number): Promise<number> => {
  const account = await accessTokenForUser(userId);
  const startedAt = new Date().toISOString();
  // Before anything was sent there is nothing to reply to, so nothing is read.
  if (!(await listReplyTargets(userId)).length) {
    await updateLastInboxSync(userId, startedAt);
    return 0;
  }
  const since = new Date(
    Date.parse(account.lastInboxSyncAt ?? account.connectedAt) - SYNC_OVERLAP_MS,
  ).toISOString();
  const { messages, complete } = await graphListInbox(account.accessToken, since);
  let stored = 0;
  /** Everything before this moment is dealt with. */
  let syncedTo = complete ? startedAt : (messages.at(-1)?.receivedDateTime ?? since);
  let failed = false;
  for (const raw of messages) {
    const message = toInboxMessage(raw);
    if (!message || sameAddress(message.fromEmail, account.email)) continue;
    try {
      const saved = await takeInMessage(userId, message, () =>
        graphMessageFiles(account.accessToken, message.id),
      );
      if (saved) stored += 1;
    } catch (error) {
      console.error(`Supplier reply ${message.id} could not be stored.`, error);
      // The next check starts here again; stored messages are not repeated.
      if (!failed) syncedTo = message.receivedAt ?? since;
      failed = true;
    }
  }
  await updateLastInboxSync(userId, syncedTo);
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
  // A slow check must not overlap the next one.
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    void ingestAllInboxes()
      .catch((error) => console.error("Inbox poller failed.", error))
      .finally(() => {
        running = false;
      });
  };
  const timer = setInterval(tick, env.mailPollMs);
  timer.unref();
  tick();
  return () => clearInterval(timer);
};
