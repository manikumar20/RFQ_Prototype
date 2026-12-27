import {
  getIntakeMailbox,
  updateIntakeMailboxTokens,
} from "../../db/mail/intakeDb.js";
import type { IntakeMessage, IntakeSourceOrigin } from "../../types/mail.js";
import { AppError, isAppError, HTTP_STATUS } from "../../utils/errors/index.js";
import {
  gmailListInboxSince,
  refreshGoogleToken,
} from "./gmailApi.js";
import { graphListMailboxSince } from "./microsoftGraph.js";
import {
  INTAKE_PROVIDERS,
  INTAKE_SOURCE_ORIGINS,
  MAIL_ERROR_CODES,
  TOKEN_REFRESH_MARGIN_MS,
} from "./mailConstants.js";
import { refreshMicrosoftToken, tokenExpiryIso } from "./microsoftOAuth.js";

export type IntakeSource = {
  provider: string;
  mailbox: string;
  origin: IntakeSourceOrigin;
};

/** The prototype reads only the simulated mailbox connected on Incoming RFQs. */
export const currentIntakeSource = async (): Promise<IntakeSource | null> => {
  const connected = await getIntakeMailbox();
  if (connected) {
    return {
      provider: connected.provider,
      mailbox: connected.email,
      origin: INTAKE_SOURCE_ORIGINS.SETTINGS,
    };
  }
  return null;
};

export const reconnectError = () =>
  AppError(
    HTTP_STATUS.BAD_REQUEST,
    "The RFQ mailbox sign-in has expired. A Super Admin must reconnect it in Settings.",
    { code: MAIL_ERROR_CODES.RFQ_MAILBOX_RECONNECT },
  );

/** Stored sign-in token, refreshed when it is about to expire. */
const settingsAccessToken = async (forceRefresh = false) => {
  const mailbox = await getIntakeMailbox();
  if (!mailbox) throw reconnectError();
  const expires = Date.parse(mailbox.tokenExpiresAt ?? "");
  if (
    !forceRefresh &&
    mailbox.accessToken &&
    Number.isFinite(expires) &&
    expires - Date.now() > TOKEN_REFRESH_MARGIN_MS
  ) {
    return mailbox.accessToken;
  }
  if (!mailbox.refreshToken) throw reconnectError();
  try {
    const tokens =
      mailbox.provider === INTAKE_PROVIDERS.GMAIL
        ? await refreshGoogleToken(mailbox.refreshToken)
        : await refreshMicrosoftToken(mailbox.refreshToken);
    await updateIntakeMailboxTokens({
      accessToken: tokens.access_token ?? "",
      refreshToken: tokens.refresh_token ?? "",
      tokenExpiresAt: tokenExpiryIso(tokens.expires_in),
    });
    return tokens.access_token ?? "";
  } catch (error) {
    console.error("RFQ mailbox token refresh failed.", error);
    throw reconnectError();
  }
};

const readInbox = async (
  source: IntakeSource,
  accessToken: string,
  sinceIso: string,
): Promise<IntakeMessage[]> => {
  if (source.provider === INTAKE_PROVIDERS.GMAIL) {
    return gmailListInboxSince(
      accessToken,
      // A signed-in Gmail token reads its own mailbox as "me".
      source.origin === INTAKE_SOURCE_ORIGINS.SETTINGS ? "me" : source.mailbox,
      sinceIso,
    );
  }
  const messages = await graphListMailboxSince(
    accessToken,
    source.mailbox,
    sinceIso,
  );
  return messages.map((message) => ({
    id: message.id,
    subject: message.subject,
    fromEmail: message.fromEmail,
    bodyText: message.bodyText,
    receivedAt: message.receivedAt,
  }));
};

const isUnauthorized = (error: unknown) =>
  isAppError(error) &&
  (error.code === MAIL_ERROR_CODES.MICROSOFT_GRAPH_UNAUTHORIZED ||
    error.code === MAIL_ERROR_CODES.GMAIL_UNAUTHORIZED);

/** Inbox messages of the common mailbox received since the given time, oldest first. */
export const listIntakeMessages = async (
  source: IntakeSource,
  sinceIso: string,
): Promise<IntakeMessage[]> => {
  try {
    return await readInbox(source, await settingsAccessToken(), sinceIso);
  } catch (error) {
    if (!isUnauthorized(error)) throw error;
    // Token rejected before its expiry (revoked, password change): refresh once.
    try {
      return await readInbox(source, await settingsAccessToken(true), sinceIso);
    } catch (retryError) {
      if (isUnauthorized(retryError)) throw reconnectError();
      throw retryError;
    }
  }
};
