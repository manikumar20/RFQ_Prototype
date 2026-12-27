import {
  deleteMicrosoftAccount,
  findMicrosoftAccountByUserId,
  updateMicrosoftTokens,
  upsertMicrosoftAccount,
} from "../../db/mail/mailDb.js";
import type { MicrosoftAccountPublic } from "../../types/mail.js";
import { AppError, isAppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { feOrigin } from "../../config/env.js";
import {
  MAIL_ERROR_CODES,
  MICROSOFT_STATE_PURPOSES,
  TOKEN_REFRESH_MARGIN_MS,
} from "./mailConstants.js";
import { graphMe } from "./microsoftGraph.js";
import {
  exchangeMicrosoftCode,
  microsoftAuthorizeUrl,
  microsoftStatePurpose,
  refreshMicrosoftToken,
  requireMicrosoftConfig,
  signMicrosoftState,
  tokenExpiryIso,
  verifyMicrosoftState,
} from "./microsoftOAuth.js";
import {
  completeRfqMailboxMicrosoft,
  rfqMailboxFailedUrl,
} from "./rfqMailboxService.js";
import type { MicrosoftAccount } from "../../types/mail.js";

export const microsoftStatus = async (
  userId: number,
): Promise<MicrosoftAccountPublic> => {
  const account = await findMicrosoftAccountByUserId(userId);
  if (!account) {
    return {
      connected: false,
      email: "",
      displayName: "",
      connectedAt: null,
    };
  }
  return {
    connected: true,
    email: account.email,
    displayName: account.displayName,
    connectedAt: account.connectedAt,
  };
};

export const microsoftConnectUrl = (userId: number) => {
  requireMicrosoftConfig();
  return microsoftAuthorizeUrl(signMicrosoftState(userId));
};

export const completeMicrosoftConnect = async (code: string, state: string) => {
  const { userId, purpose } = verifyMicrosoftState(state);
  // Same Azure app and redirect URI; the state says which mailbox this is.
  if (purpose === MICROSOFT_STATE_PURPOSES.RFQ_MAILBOX) {
    return completeRfqMailboxMicrosoft(code, userId);
  }
  const tokens = await exchangeMicrosoftCode(code);
  const me = await graphMe(tokens.access_token ?? "");
  await upsertMicrosoftAccount({
    userId,
    microsoftId: me.id,
    email: me.email,
    displayName: me.displayName,
    accessToken: tokens.access_token ?? "",
    refreshToken: tokens.refresh_token ?? "",
    tokenExpiresAt: tokenExpiryIso(tokens.expires_in),
  });
  return `${feOrigin()}/profile?microsoft=connected`;
};

export const microsoftConnectFailedUrl = (state?: string) =>
  microsoftStatePurpose(state) === MICROSOFT_STATE_PURPOSES.RFQ_MAILBOX
    ? rfqMailboxFailedUrl()
    : `${feOrigin()}/profile?microsoft=error`;

export const disconnectMicrosoft = async (userId: number) => {
  await deleteMicrosoftAccount(userId);
};

const tokenStillValid = (expiresAt: string | null) => {
  if (!expiresAt) return false;
  const expires = Date.parse(expiresAt);
  if (!Number.isFinite(expires)) return false;
  return expires - Date.now() > TOKEN_REFRESH_MARGIN_MS;
};

export const accessTokenForUser = async (
  userId: number,
  forceRefresh = false,
): Promise<MicrosoftAccount> => {
  const account = await findMicrosoftAccountByUserId(userId);
  if (!account) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Connect Microsoft Outlook on your profile before sending or reading mail.",
      { code: "MICROSOFT_NOT_CONNECTED" },
    );
  }
  if (!forceRefresh && tokenStillValid(account.tokenExpiresAt)) return account;
  if (!account.refreshToken) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Microsoft sign-in expired. Reconnect Outlook on your profile.",
      { code: "MICROSOFT_RECONNECT" },
    );
  }
  const tokens = await refreshMicrosoftToken(account.refreshToken);
  const expiresAt = tokenExpiryIso(tokens.expires_in);
  await updateMicrosoftTokens(
    userId,
    tokens.access_token ?? "",
    tokens.refresh_token ?? "",
    expiresAt,
  );
  return {
    ...account,
    accessToken: tokens.access_token ?? account.accessToken,
    refreshToken: tokens.refresh_token || account.refreshToken,
    tokenExpiresAt: expiresAt,
  };
};

const mailboxUnauthorizedError = (email: string) =>
  AppError(
    HTTP_STATUS.BAD_REQUEST,
    `Microsoft refused to send mail as ${email || "this Outlook account"}. Use a Microsoft 365 mailbox with Exchange Online (not a personal or unlicensed account), then disconnect and connect again on Profile.`,
    { code: "MICROSOFT_MAILBOX_UNAUTHORIZED" },
  );

export const withMicrosoftAccessToken = async <T>(
  userId: number,
  run: (accessToken: string) => Promise<T>,
): Promise<T> => {
  const first = await accessTokenForUser(userId);
  try {
    return await run(first.accessToken);
  } catch (error) {
    if (
      !isAppError(error) ||
      error.code !== MAIL_ERROR_CODES.MICROSOFT_GRAPH_UNAUTHORIZED
    ) {
      throw error;
    }
    const refreshed = await accessTokenForUser(userId, true);
    try {
      return await run(refreshed.accessToken);
    } catch (retryError) {
      if (
        isAppError(retryError) &&
        retryError.code === MAIL_ERROR_CODES.MICROSOFT_GRAPH_UNAUTHORIZED
      ) {
        throw mailboxUnauthorizedError(refreshed.email);
      }
      throw retryError;
    }
  }
};
