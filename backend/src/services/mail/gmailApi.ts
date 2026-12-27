import {
  googleConfigured,
  googleRedirectUri,
} from "../../config/env.js";
import type { IntakeMessage } from "../../types/mail.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { mockGmail, mockSignInCode, mockTokens } from "../external/mockMail.js";
import { MAILBOX_MAX_MESSAGES } from "./mailConstants.js";
import { mailBodyText } from "./microsoftGraph.js";

const LIST_PAGE_SIZE = 100;

type GmailPart = {
  mimeType?: string;
  headers?: { name?: string; value?: string }[];
  body?: { data?: string };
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

/** Test mode: skips the Google page and returns straight to our callback. */
export const googleAuthorizeUrl = (state: string) => {
  requireGoogleConfig();
  const params = new URLSearchParams({ code: mockSignInCode(null), state });
  return `${googleRedirectUri()}?${params.toString()}`;
};

export const exchangeGoogleCode = async (code: string) => mockTokens(code);

export const refreshGoogleToken = async (refreshToken: string) =>
  mockTokens(refreshToken);

const gmail = async <T>(_accessToken: string, path: string): Promise<T> =>
  (await mockGmail(path)) as T;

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
  const body =
    partText(message.payload, "text/plain") ||
    partText(message.payload, "text/html") ||
    message.snippet ||
    "";
  return {
    id: message.id,
    subject: headerValue(message.payload, "Subject"),
    fromEmail: addressOf(headerValue(message.payload, "From")),
    bodyText: mailBodyText(body),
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

/** Address of the mailbox the token belongs to. */
export const gmailProfileEmail = async (accessToken: string) => {
  const profile = await gmail<{ emailAddress?: string }>(
    accessToken,
    "/users/me/profile",
  );
  return (profile.emailAddress ?? "").trim().toLowerCase();
};
