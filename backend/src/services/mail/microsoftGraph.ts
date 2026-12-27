import { mockGraph } from "../external/mockMail.js";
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
const INBOX_PAGE_SIZE = 25;
const MAILBOX_PAGE_SIZE = 50;

const graph = async <T>(
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<T> => (await mockGraph(accessToken, path, init)) as T;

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

export const graphCreateAndSendMail = async (
  accessToken: string,
  input: {
    to: string;
    subject: string;
    html: string;
    attachments?: MailAttachment[];
  },
) => {
  await graph<undefined>(accessToken, "/me/sendMail", {
    method: "POST",
    body: JSON.stringify({
      message: {
        subject: input.subject,
        body: { contentType: "HTML", content: input.html },
        toRecipients: [{ emailAddress: { address: input.to } }],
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
  const recent = await graph<{ value?: GraphMessage[] }>(
    accessToken,
    "/me/mailFolders/sentItems/messages?$top=8&$orderby=sentDateTime desc&$select=id,subject,conversationId,internetMessageId",
  ).catch(() => ({ value: [] as GraphMessage[] }));
  const sent =
    recent.value?.find((message) => message.subject === input.subject) ??
    recent.value?.[0];
  return {
    graphMessageId: sent?.id ?? "",
    conversationId: sent?.conversationId ?? "",
    internetMessageId: sent?.internetMessageId ?? "",
  };
};

const graphInboxParams = (sinceIso: string | null) => {
  const params = new URLSearchParams({
    $top: String(INBOX_PAGE_SIZE),
    $orderby: "receivedDateTime desc",
    $select:
      "id,subject,body,bodyPreview,conversationId,internetMessageId,receivedDateTime,from",
  });
  if (sinceIso) {
    const stamp = sinceIso.replace(/\.\d{3}Z$/, "Z");
    params.set("$filter", `receivedDateTime ge ${stamp}`);
  }
  return params;
};

export const graphListInbox = async (
  accessToken: string,
  sinceIso: string | null,
): Promise<GraphMessage[]> => {
  const load = async (since: string | null) =>
    graph<{ value?: GraphMessage[] }>(
      accessToken,
      `/me/mailFolders/inbox/messages?${graphInboxParams(since).toString()}`,
    );
  try {
    const data = await load(sinceIso);
    return data.value ?? [];
  } catch (error) {
    if (!sinceIso) throw error;
    const data = await load(null);
    return data.value ?? [];
  }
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
): Promise<InboxMessage[]> => {
  const params = new URLSearchParams({
    $top: String(MAILBOX_PAGE_SIZE),
    $orderby: "receivedDateTime asc",
    $filter: `receivedDateTime ge ${sinceIso.replace(/\.\d{3}Z$/, "Z")}`,
    $select: "id,subject,body,bodyPreview,receivedDateTime,from",
  });
  let path: string | null =
    `/users/${encodeURIComponent(mailbox)}/mailFolders/inbox/messages?${params.toString()}`;
  const messages: InboxMessage[] = [];
  while (path && messages.length < maxMessages) {
    const page: { value?: GraphMessage[]; "@odata.nextLink"?: string } =
      await graph(accessToken, path);
    for (const raw of page.value ?? []) {
      const message = toInboxMessage(raw);
      if (message) messages.push(message);
    }
    const next = page["@odata.nextLink"];
    path = next ? next.replace(GRAPH_BASE, "") : null;
  }
  return messages.slice(0, maxMessages);
};
