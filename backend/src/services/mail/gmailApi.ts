import {
  env,
  googleConfigured,
  googleRedirectUri,
} from "../../config/env.js";
import type {
  IntakeAttachment,
  IntakeMessage,
  IntakeMessageSource,
} from "../../types/mail.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import {
  liveGmail,
  liveGoogleAuthorizeUrl,
  liveGoogleCode,
  liveGoogleRefresh,
} from "../external/liveMail.js";
import { mockGmail, mockSignInCode, mockTokens } from "../external/mockMail.js";
import { MAILBOX_MAX_MESSAGES } from "./mailConstants.js";
import { mailBodyLines } from "./microsoftGraph.js";

const LIST_PAGE_SIZE = 100;

type GmailPart = {
  mimeType?: string;
  headers?: { name?: string; value?: string }[];
  /** Set on attachments. */
  filename?: string;
  body?: { data?: string; attachmentId?: string };
  parts?: GmailPart[];
};

type GmailMessage = {
  id?: string;
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart;
};

const requireGoogleConfig = () => {
  if (!googleConfigured()) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Google sign-in is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
      { code: "GOOGLE_NOT_CONFIGURED" },
    );
  }
};

/** The Google sign-in page. Test mode skips it and returns straight to our callback. */
export const googleAuthorizeUrl = (state: string) => {
  requireGoogleConfig();
  if (env.mailMode === "live") return liveGoogleAuthorizeUrl(state);
  const params = new URLSearchParams({ code: mockSignInCode(null), state });
  return `${googleRedirectUri()}?${params.toString()}`;
};

export const exchangeGoogleCode = async (code: string) =>
  env.mailMode === "live" ? liveGoogleCode(code) : mockTokens(code);

export const refreshGoogleToken = async (refreshToken: string) =>
  env.mailMode === "live" ? liveGoogleRefresh(refreshToken) : mockTokens(refreshToken);

const gmail = async <T>(accessToken: string, path: string): Promise<T> =>
  (await (env.mailMode === "live" ? liveGmail(accessToken, path) : mockGmail(path))) as T;

const decodeBody = (data?: string) =>
  data ? Buffer.from(data, "base64url").toString("utf8") : "";

const partText = (part: GmailPart | undefined, mimeType: string): string => {
  if (!part) return "";
  if (part.mimeType === mimeType && part.body?.data) {
    return decodeBody(part.body.data);
  }
  for (const child of part.parts ?? []) {
    const text = partText(child, mimeType);
    if (text) return text;
  }
  return "";
};

const headerValue = (part: GmailPart | undefined, name: string) =>
  part?.headers?.find(
    (header) => header.name?.toLowerCase() === name.toLowerCase(),
  )?.value ?? "";

const addressOf = (from: string) =>
  (/<([^>]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase();

const toIntakeMessage = (message: GmailMessage): IntakeMessage | null => {
  if (!message.id) return null;
  const received = Number(message.internalDate);
  const plain = partText(message.payload, "text/plain");
  const html = plain ? "" : partText(message.payload, "text/html");
  return {
    id: message.id,
    subject: headerValue(message.payload, "Subject"),
    fromEmail: addressOf(headerValue(message.payload, "From")),
    bodyText: mailBodyLines(
      plain || html || message.snippet || "",
      Boolean(html),
    ),
    receivedAt: Number.isFinite(received)
      ? new Date(received).toISOString()
      : null,
  };
};

/** Inbox messages received since the given time, oldest first. */
export const gmailListInboxSince = async (
  accessToken: string,
  mailbox: string,
  sinceIso: string,
  maxMessages = MAILBOX_MAX_MESSAGES,
): Promise<IntakeMessage[]> => {
  const user = encodeURIComponent(mailbox);
  const after = Math.floor(Date.parse(sinceIso) / 1000);
  const ids: string[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: `in:inbox after:${after}`,
      maxResults: String(LIST_PAGE_SIZE),
    });
    if (pageToken) params.set("pageToken", pageToken);
    const page = await gmail<{
      messages?: { id?: string }[];
      nextPageToken?: string;
    }>(accessToken, `/users/${user}/messages?${params.toString()}`);
    for (const item of page.messages ?? []) {
      if (item.id) ids.push(item.id);
    }
    pageToken = page.nextPageToken ?? "";
  } while (pageToken && ids.length < maxMessages);

  const messages: IntakeMessage[] = [];
  for (const id of ids.slice(0, maxMessages)) {
    const raw = await gmail<GmailMessage>(
      accessToken,
      `/users/${user}/messages/${encodeURIComponent(id)}?format=full`,
    );
    const message = toIntakeMessage(raw);
    if (message) messages.push(message);
  }
  return messages.sort(
    (left, right) =>
      Date.parse(left.receivedAt ?? "") - Date.parse(right.receivedAt ?? ""),
  );
};

const attachmentParts = (part: GmailPart | undefined): GmailPart[] =>
  part
    ? [
        ...(part.filename ? [part] : []),
        ...(part.parts ?? []).flatMap(attachmentParts),
      ]
    : [];

/** Pictures inside the text, such as a logo in a signature. */
const isInline = (part: GmailPart) =>
  /^inline/i.test(headerValue(part, "Content-Disposition"));

export const gmailMessageSource = async (
  accessToken: string,
  mailbox: string,
  messageId: string,
): Promise<IntakeMessageSource> => {
  const base = `/users/${encodeURIComponent(mailbox)}/messages/${encodeURIComponent(messageId)}`;
  const [full, raw] = await Promise.all([
    gmail<GmailMessage>(accessToken, `${base}?format=full`),
    gmail<{ raw?: string }>(accessToken, `${base}?format=raw`),
  ]);
  if (!raw.raw) throw new Error("Gmail did not return the original email.");
  const attachments: IntakeAttachment[] = [];
  for (const part of attachmentParts(full.payload)) {
    if (isInline(part)) continue;
    const id = part.body?.attachmentId;
    const { data } = id
      ? await gmail<{ data?: string }>(
          accessToken,
          `${base}/attachments/${encodeURIComponent(id)}`,
        )
      : { data: part.body?.data };
    attachments.push({
      name: part.filename ?? "",
      contentType: part.mimeType ?? "",
      content: Buffer.from(data ?? "", "base64url"),
    });
  }
  return { raw: Buffer.from(raw.raw, "base64url"), attachments };
};

/** Address of the mailbox the token belongs to. */
export const gmailProfileEmail = async (accessToken: string) => {
  const profile = await gmail<{ emailAddress?: string }>(
    accessToken,
    "/users/me/profile",
  );
  return (profile.emailAddress ?? "").trim().toLowerCase();
};
