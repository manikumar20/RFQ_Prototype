import {
  env,
  googleRedirectUri,
  microsoftRedirectUri,
} from "../../config/env.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { MAIL_ERROR_CODES } from "../mail/mailConstants.js";

/**
 * Real Microsoft Graph and Gmail, used only with MAIL_MODE=live. mockMail.ts
 * is its stand-in with the same answers and no network.
 */

const GRAPH_BASE = "https://graph.microsoft.com/v1.0";
const GMAIL_BASE = "https://gmail.googleapis.com/gmail/v1";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const MICROSOFT_SCOPES = "offline_access openid email profile User.Read Mail.Send Mail.Read";
const GOOGLE_SCOPES = "openid email https://www.googleapis.com/auth/gmail.readonly";
const TIMEOUT_MS = 60_000;

const microsoftAuthority = () =>
  `https://login.microsoftonline.com/${encodeURIComponent(env.microsoftTenantId)}/oauth2/v2.0`;

export const liveMicrosoftAuthorizeUrl = (state: string) =>
  `${microsoftAuthority()}/authorize?${new URLSearchParams({
    client_id: env.microsoftClientId,
    response_type: "code",
    redirect_uri: microsoftRedirectUri(),
    response_mode: "query",
    scope: MICROSOFT_SCOPES,
    state,
    prompt: "select_account",
  })}`;

export const liveGoogleAuthorizeUrl = (state: string) =>
  `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: googleRedirectUri(),
    response_type: "code",
    scope: GOOGLE_SCOPES,
    access_type: "offline",
    prompt: "consent select_account",
    state,
  })}`;

type Tokens = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};

const tokenRequest = async (url: string, provider: string, values: Record<string, string>) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(values),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => ({}))) as Tokens;
  if (!response.ok || !data.access_token) {
    throw AppError(
      HTTP_STATUS.BAD_GATEWAY,
      `${provider} sign-in: ${data.error_description || data.error || "no answer."}`,
      { code: "MAIL_SIGN_IN_FAILED" },
    );
  }
  return data;
};

const microsoftTokens = (values: Record<string, string>) =>
  tokenRequest(`${microsoftAuthority()}/token`, "Microsoft", {
    client_id: env.microsoftClientId,
    client_secret: env.microsoftClientSecret,
    scope: MICROSOFT_SCOPES,
    ...values,
  });

const googleTokens = (values: Record<string, string>) =>
  tokenRequest(GOOGLE_TOKEN_URL, "Google", {
    client_id: env.googleClientId,
    client_secret: env.googleClientSecret,
    ...values,
  });

export const liveMicrosoftCode = (code: string) =>
  microsoftTokens({ grant_type: "authorization_code", code, redirect_uri: microsoftRedirectUri() });
export const liveMicrosoftRefresh = (refreshToken: string) =>
  microsoftTokens({ grant_type: "refresh_token", refresh_token: refreshToken });
export const liveGoogleCode = (code: string) =>
  googleTokens({ grant_type: "authorization_code", code, redirect_uri: googleRedirectUri() });
export const liveGoogleRefresh = (refreshToken: string) =>
  googleTokens({ grant_type: "refresh_token", refresh_token: refreshToken });

type ApiError = { error?: { code?: string | number; message?: string } };

const call = async (
  url: string,
  provider: string,
  unauthorizedCode: string,
  accessToken: string,
  init: RequestInit,
): Promise<unknown> => {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    const { error } = (await response.json().catch(() => ({}))) as ApiError;
    throw AppError(
      // 4xx: it was refused, so nothing was sent. 5xx: the result is unknown.
      response.status < 500 ? HTTP_STATUS.BAD_REQUEST : HTTP_STATUS.BAD_GATEWAY,
      `${provider}: ${error?.message || error?.code || response.statusText || "request failed."}`,
      {
        code:
          response.status === HTTP_STATUS.UNAUTHORIZED ? unauthorizedCode : "MAIL_REQUEST_FAILED",
      },
    );
  }
  if (response.status === 202 || response.status === HTTP_STATUS.NO_CONTENT) return undefined;
  // "/$value" is the original email, not JSON.
  if (url.endsWith("/$value")) return Buffer.from(await response.arrayBuffer());
  return response.json();
};

export const liveGraph = (accessToken: string, path: string, init: RequestInit = {}) =>
  call(
    // The token belongs to the mailbox, and "me" also works for personal accounts.
    `${GRAPH_BASE}${path.replace(/^\/users\/[^/]+\//, "/me/")}`,
    "Microsoft",
    MAIL_ERROR_CODES.MICROSOFT_GRAPH_UNAUTHORIZED,
    accessToken,
    init,
  );

export const liveGmail = (accessToken: string, path: string) =>
  call(`${GMAIL_BASE}${path}`, "Gmail", MAIL_ERROR_CODES.GMAIL_UNAUTHORIZED, accessToken, {});

/** Reserved names that no real mailbox can have, such as the sample suppliers. */
export const isSampleAddress = (address: string) =>
  /[@.](example|test|invalid|localhost)$/i.test(address.trim()) ||
  /@example\.(com|net|org)$/i.test(address.trim());
