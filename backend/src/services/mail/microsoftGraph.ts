import type {
  IntakeAttachment,
  IntakeMessage,
  IntakeMessageSource,
} from "../../types/mail.js";
import { env } from "../../config/env.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { isSampleAddress, liveGraph } from "../external/liveMail.js";
import { mockGraph } from "../external/mockMail.js";
import { htmlPlainText } from "../rfq/documentText.js";
import {
  MAILBOX_MAX_MESSAGES,
  MAIL_BODY_MAX_CHARS,
} from "./mailConstants.js";

type GraphUser = {
  id?: string;
  displayName?: string;
  mail?: string;
  userPrincipalName?: string;
};

type GraphMessage = {
  id?: string;
  subject?: string;
  body?: { content?: string; contentType?: string };
  bodyPreview?: string;
  conversationId?: string;
  internetMessageId?: string;
  receivedDateTime?: string;
  from?: { emailAddress?: { address?: string; name?: string } };
};

const GRAPH_BASE = "https://graph.microsoft.com/v1.0";

const MAILBOX_PAGE_SIZE = 50;

const graph = async <T>(
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<T> =>
  (await (env.mailMode === "live"
    ? liveGraph(accessToken, path, init)
    : mockGraph(accessToken, path, init))) as T;

export const graphMe = async (accessToken: string) => {
  const me = await graph<GraphUser>(accessToken, "/me");
  return {
    id: me.id ?? "",
    displayName: me.displayName ?? "",
    email: me.mail || me.userPrincipalName || "",
  };
};

export type MailAttachment = {
  name: string;
  contentType: string;
  content: Buffer;
};

/** Hidden property on sent mail, so one email can be found again for certain. */
const SEND_KEY_PROPERTY =
  "String {8f3c1d52-6b0e-4a57-9c36-2f1f5f0f7a11} Name RfqSendKey";

export type SentMail = {
  graphMessageId: string;
  conversationId: string;
  internetMessageId: string;
};

/** The email sent with this key, or null when this mailbox has none. */
export const graphFindSentMail = async (
  accessToken: string,
  sendKey: string,
): Promise<SentMail | null> => {
  const params = new URLSearchParams({
    $filter: `isDraft eq false and singleValueExtendedProperties/Any(ep: ep/id eq '${SEND_KEY_PROPERTY}' and ep/value eq '${sendKey}')`,
    $select: "id,conversationId,internetMessageId",
    $top: "1",
  });
  const { value } = await graph<{ value?: GraphMessage[] }>(
    accessToken,
    `/me/messages?${params.toString()}`,
  );
  const found = value?.[0];
  return found
    ? {
        graphMessageId: found.id ?? "",
        conversationId: found.conversationId ?? "",
        internetMessageId: found.internetMessageId ?? "",
      }
    : null;
};

export const graphSendMail = async (
  accessToken: string,
  input: {
    sendKey: string;
    to: string;
    subject: string;
    html: string;
    attachments?: MailAttachment[];
  },
): Promise<void> => {
  if (env.mailMode === "live" && isSampleAddress(input.to)) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      `${input.to} is a sample address. Give the supplier a real email address first.`,
      { code: "SAMPLE_ADDRESS" },
    );
  }
  await graph<undefined>(accessToken, "/me/sendMail", {
    method: "POST",
    body: JSON.stringify({
      message: {
        subject: input.subject,
        body: { contentType: "HTML", content: input.html },
        toRecipients: [{ emailAddress: { address: input.to } }],
        singleValueExtendedProperties: [
          { id: SEND_KEY_PROPERTY, value: input.sendKey },
        ],
        ...(input.attachments?.length
          ? {
              attachments: input.attachments.map((file) => ({
                "@odata.type": "#microsoft.graph.fileAttachment",
                name: file.name,
                contentType: file.contentType,
                contentBytes: file.content.toString("base64"),
              })),
            }
          : {}),
      },
      saveToSentItems: true,
    }),
  });
};

/**
 * A user's inbox since a moment, oldest first and page by page, so nothing is
 * skipped. `complete` is false when more is left for the next check.
 */
export const graphListInbox = async (
  accessToken: string,
  sinceIso: string,
  maxMessages = MAILBOX_MAX_MESSAGES,
): Promise<{ messages: GraphMessage[]; complete: boolean }> => {
  const params = new URLSearchParams({
    $top: String(MAILBOX_PAGE_SIZE),
    $orderby: "receivedDateTime asc",
    $filter: `receivedDateTime ge ${sinceIso.replace(/\.\d{3}Z$/, "Z")}`,
    $select:
      "id,subject,body,bodyPreview,conversationId,internetMessageId,receivedDateTime,from",
  });
  let path: string | null = `/me/mailFolders/inbox/messages?${params.toString()}`;
  const messages: GraphMessage[] = [];
  while (path && messages.length < maxMessages) {
    const page: { value?: GraphMessage[]; "@odata.nextLink"?: string } =
      await graph(accessToken, path);
    messages.push(...(page.value ?? []));
    const next = page["@odata.nextLink"];
    path = next ? next.replace(GRAPH_BASE, "") : null;
  }
  return { messages, complete: !path };
};

export const messageFromEmail = (message: GraphMessage) =>
  (message.from?.emailAddress?.address ?? "").trim().toLowerCase();

export const messageBodyText = (message: GraphMessage) =>
  mailBodyText(message.body?.content || message.bodyPreview || "");

/** Plain text of an HTML or text email body, capped for AI prompts. */
export const mailBodyText = (raw: string) =>
  raw
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAIL_BODY_MAX_CHARS);

/** Whole email body as text with its line breaks, so lines can be cited. */
export const mailBodyLines = (raw: string, isHtml: boolean) =>
  (isHtml ? htmlPlainText(Buffer.from(raw, "utf8")) : raw)
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export type InboxMessage = {
  id: string;
  subject: string;
  fromEmail: string;
  bodyText: string;
  conversationId: string;
  internetMessageId: string;
  receivedAt: string | null;
};

export const toInboxMessage = (message: GraphMessage): InboxMessage | null => {
  if (!message.id) return null;
  return {
    id: message.id,
    subject: message.subject ?? "",
    fromEmail: messageFromEmail(message),
    bodyText: messageBodyText(message),
    conversationId: message.conversationId ?? "",
    internetMessageId: message.internetMessageId ?? "",
    receivedAt: message.receivedDateTime ?? null,
  };
};

/**
 * Inbox of one named mailbox, oldest first, read with an app-only token
 * (the common RFQ mailbox; no user sign-in).
 */
export const graphListMailboxSince = async (
  accessToken: string,
  mailbox: string,
  sinceIso: string,
  maxMessages = MAILBOX_MAX_MESSAGES,
): Promise<IntakeMessage[]> => {
  const params = new URLSearchParams({
    $top: String(MAILBOX_PAGE_SIZE),
    $orderby: "receivedDateTime asc",
    $filter: `receivedDateTime ge ${sinceIso.replace(/\.\d{3}Z$/, "Z")}`,
    $select: "id,subject,body,bodyPreview,receivedDateTime,from",
  });
  let path: string | null =
    `/users/${encodeURIComponent(mailbox)}/mailFolders/inbox/messages?${params.toString()}`;
  const messages: IntakeMessage[] = [];
  while (path && messages.length < maxMessages) {
    const page: { value?: GraphMessage[]; "@odata.nextLink"?: string } =
      await graph(accessToken, path);
    for (const raw of page.value ?? []) {
      if (!raw.id) continue;
      messages.push({
        id: raw.id,
        subject: raw.subject ?? "",
        fromEmail: messageFromEmail(raw),
        bodyText: mailBodyLines(
          raw.body?.content || raw.bodyPreview || "",
          raw.body?.contentType?.toLowerCase() === "html",
        ),
        receivedAt: raw.receivedDateTime ?? null,
      });
    }
    const next = page["@odata.nextLink"];
    path = next ? next.replace(GRAPH_BASE, "") : null;
  }
  return messages.slice(0, maxMessages);
};

type GraphAttachment = {
  name?: string;
  contentType?: string;
  isInline?: boolean;
  /** Only on file attachments; attached emails and cloud links have none. */
  contentBytes?: string;
};

const mailFiles = (listed: { value?: GraphAttachment[] }): IntakeAttachment[] =>
  (listed.value ?? [])
    // Pictures inside the text, such as a logo in a signature.
    .filter((file) => !file.isInline)
    .map((file) => ({
      name: file.name ?? "",
      contentType: file.contentType ?? "",
      content: Buffer.from(file.contentBytes ?? "", "base64"),
    }));

/** Files on a message in the signed-in user's own mailbox. */
export const graphMessageFiles = async (accessToken: string, messageId: string) =>
  mailFiles(
    await graph<{ value?: GraphAttachment[] }>(
      accessToken,
      `/me/messages/${encodeURIComponent(messageId)}/attachments`,
    ),
  );

export const graphMessageSource = async (
  accessToken: string,
  mailbox: string,
  messageId: string,
): Promise<IntakeMessageSource> => {
  const base = `/users/${encodeURIComponent(mailbox)}/messages/${encodeURIComponent(messageId)}`;
  const [raw, listed] = await Promise.all([
    graph<Buffer>(accessToken, `${base}/$value`),
    graph<{ value?: GraphAttachment[] }>(accessToken, `${base}/attachments`),
  ]);
  return {
    raw,
    attachments: mailFiles(listed),
  };
};
