import jwt from "jsonwebtoken";
import {
  env,
  microsoftConfigured,
  microsoftRedirectUri,
} from "../../config/env.js";
import {
  liveMicrosoftAuthorizeUrl,
  liveMicrosoftCode,
  liveMicrosoftRefresh,
} from "../external/liveMail.js";
import { mockSignInCode, mockTokens } from "../external/mockMail.js";
import type { MicrosoftStatePurpose } from "../../types/mail.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import {
  DEFAULT_TOKEN_TTL_SECONDS,
  MICROSOFT_STATE_PURPOSES,
  OAUTH_STATE_EXPIRES_IN,
} from "./mailConstants.js";

type OAuthState = {
  sub?: string | number;
  purpose?: string;
};

export const requireMicrosoftConfig = () => {
  if (!microsoftConfigured()) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Microsoft mail is not configured. Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET.",
      { code: "MICROSOFT_NOT_CONFIGURED" },
    );
  }
};

export const signMicrosoftState = (
  userId: number,
  purpose: MicrosoftStatePurpose = MICROSOFT_STATE_PURPOSES.USER_MAILBOX,
) =>
  jwt.sign({ sub: String(userId), purpose }, env.jwtSecret, {
    expiresIn: OAUTH_STATE_EXPIRES_IN,
  });

export const verifyMicrosoftState = (
  state: string,
): { userId: number; purpose: MicrosoftStatePurpose } => {
  try {
    const payload = jwt.verify(state, env.jwtSecret) as OAuthState;
    const purpose = Object.values(MICROSOFT_STATE_PURPOSES).find(
      (value) => value === payload.purpose,
    );
    if (!purpose) {
      throw new Error("bad purpose");
    }
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId < 1) {
      throw new Error("bad user");
    }
    return { userId, purpose };
  } catch {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Microsoft sign-in expired. Try again.",
      { code: "MICROSOFT_STATE_INVALID" },
    );
  }
};

/** Purpose of a callback's state without failing; used to pick the error page. */
export const microsoftStatePurpose = (state: string | undefined) => {
  if (!state) return MICROSOFT_STATE_PURPOSES.USER_MAILBOX;
  try {
    return verifyMicrosoftState(state).purpose;
  } catch {
    return MICROSOFT_STATE_PURPOSES.USER_MAILBOX;
  }
};

/** The Microsoft sign-in page. Test mode skips it and returns straight to our callback. */
export const microsoftAuthorizeUrl = (state: string) => {
  requireMicrosoftConfig();
  if (env.mailMode === "live") return liveMicrosoftAuthorizeUrl(state);
  const { userId, purpose } = verifyMicrosoftState(state);
  const params = new URLSearchParams({
    code: mockSignInCode(
      purpose === MICROSOFT_STATE_PURPOSES.RFQ_MAILBOX ? null : String(userId),
    ),
    state,
  });
  return `${microsoftRedirectUri()}?${params.toString()}`;
};

export const exchangeMicrosoftCode = async (code: string) =>
  env.mailMode === "live" ? liveMicrosoftCode(code) : mockTokens(code);

export const refreshMicrosoftToken = async (refreshToken: string) =>
  env.mailMode === "live" ? liveMicrosoftRefresh(refreshToken) : mockTokens(refreshToken);

export const tokenExpiryIso = (expiresIn?: number) => {
  const seconds = Number(expiresIn);
  const ms =
    Number.isFinite(seconds) && seconds > 0
      ? seconds * 1000
      : DEFAULT_TOKEN_TTL_SECONDS * 1000;
  return new Date(Date.now() + ms).toISOString();
};
