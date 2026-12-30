import { withTransaction } from "../../db/_shared/index.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES, type AuditAction } from "../../types/audit.js";
import jwt from "jsonwebtoken";
import {
  env,
  feOrigin,
  googleConfigured,
  microsoftConfigured,
} from "../../config/env.js";
import type { ListPagingQuery } from "../../db/_shared/paging.js";
import {
  deleteIntakeMailbox,
  getIntakeMailbox,
  listIntakeEmails,
  saveIntakeMailbox,
} from "../../db/mail/intakeDb.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import {
  exchangeGoogleCode,
  gmailProfileEmail,
  googleAuthorizeUrl,
} from "./gmailApi.js";
import { currentIntakeSource } from "./intakeMailbox.js";
import { lastIntakeCheck } from "./intakePoller.js";
import {
  GOOGLE_STATE_PURPOSES,
  INTAKE_PROVIDERS,
  MAIL_ERROR_CODES,
  MICROSOFT_STATE_PURPOSES,
  OAUTH_STATE_EXPIRES_IN,
} from "./mailConstants.js";
import { graphMe } from "./microsoftGraph.js";
import {
  exchangeMicrosoftCode,
  microsoftAuthorizeUrl,
  requireMicrosoftConfig,
  signMicrosoftState,
  tokenExpiryIso,
} from "./microsoftOAuth.js";

/**
 * Mailbox settings on Incoming RFQs (Super Admin): connect the one common
 * mailbox whose invitation emails become RFQs. Separate from each user's own
 * Outlook on Profile, which is used for supplier enquiries.
 */

const MINUTE_MS = 60_000;

const incomingRfqsUrl = (result: "connected" | "error") =>
  `${feOrigin()}/rfqs/unassigned?mailbox=${result}`;

export const rfqMailboxConnectedUrl = () => incomingRfqsUrl("connected");
export const rfqMailboxFailedUrl = () => incomingRfqsUrl("error");

export const rfqMailboxStatus = async () => {
  const [connected, source] = await Promise.all([
    getIntakeMailbox(),
    currentIntakeSource(),
  ]);
  return {
    connected: Boolean(source),
    origin: source?.origin ?? null,
    provider: source?.provider ?? "",
    email: source?.mailbox ?? "",
    displayName: connected?.displayName ?? "",
    connectedAt: connected?.connectedAt ?? null,
    connectedByName: connected?.connectedByName ?? "",
    lastCheckedAt: lastIntakeCheck.at,
    lastError: lastIntakeCheck.error,
    needsReconnect:
      lastIntakeCheck.errorCode === MAIL_ERROR_CODES.RFQ_MAILBOX_RECONNECT,
    lastCounts: lastIntakeCheck.counts,
    pollIntervalMinutes: Math.round(env.rfqIntakePollMs / MINUTE_MS),
    providers: {
      microsoft: microsoftConfigured(),
      gmail: googleConfigured(),
    },
  };
};

export const rfqMailboxConnectUrl = (provider: string, userId: number) => {
  if (provider === INTAKE_PROVIDERS.MICROSOFT) {
    requireMicrosoftConfig();
    return microsoftAuthorizeUrl(
      signMicrosoftState(userId, MICROSOFT_STATE_PURPOSES.RFQ_MAILBOX),
    );
  }
  if (provider === INTAKE_PROVIDERS.GMAIL) {
    return googleAuthorizeUrl(
      jwt.sign(
        { sub: String(userId), purpose: GOOGLE_STATE_PURPOSES.RFQ_MAILBOX },
        env.jwtSecret,
        { expiresIn: OAUTH_STATE_EXPIRES_IN },
      ),
    );
  }
  throw AppError(HTTP_STATUS.BAD_REQUEST, "Choose Microsoft or Gmail.", {
    code: "RFQ_MAILBOX_PROVIDER_INVALID",
  });
};

const auditMailbox = (
  action: AuditAction,
  userId: number,
  data: Record<string, unknown> = {},
) =>
  recordAudit({
    actorId: userId,
    action,
    entityType: AUDIT_ENTITIES.MAILBOX,
    entityId: "rfq_intake",
    data,
  });

const connectMailbox = (input: Parameters<typeof saveIntakeMailbox>[0]) =>
  withTransaction(async () => {
    await saveIntakeMailbox(input);
    await auditMailbox(AUDIT_ACTIONS.MAILBOX_CONNECTED, input.connectedBy, {
      provider: input.provider,
      email: input.email,
    });
  });

/** Microsoft callback for a state signed with the RFQ_MAILBOX purpose. */
export const completeRfqMailboxMicrosoft = async (
  code: string,
  userId: number,
) => {
  const tokens = await exchangeMicrosoftCode(code);
  const me = await graphMe(tokens.access_token ?? "");
  await connectMailbox({
    provider: INTAKE_PROVIDERS.MICROSOFT,
    email: me.email.trim().toLowerCase(),
    displayName: me.displayName,
    accessToken: tokens.access_token ?? "",
    refreshToken: tokens.refresh_token ?? "",
    tokenExpiresAt: tokenExpiryIso(tokens.expires_in),
    connectedBy: userId,
  });
  return rfqMailboxConnectedUrl();
};

const verifyGoogleState = (state: string) => {
  try {
    const payload = jwt.verify(state, env.jwtSecret) as {
      sub?: string;
      purpose?: string;
    };
    const userId = Number(payload.sub);
    if (payload.purpose !== GOOGLE_STATE_PURPOSES.RFQ_MAILBOX || !Number.isInteger(userId)) {
      throw new Error("bad state");
    }
    return userId;
  } catch {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Google sign-in expired. Try again.",
      { code: "GOOGLE_STATE_INVALID" },
    );
  }
};

export const completeRfqMailboxGoogle = async (code: string, state: string) => {
  const userId = verifyGoogleState(state);
  const tokens = await exchangeGoogleCode(code);
  if (!tokens.refresh_token) {
    throw AppError(
      HTTP_STATUS.BAD_GATEWAY,
      "Google did not grant offline access. Try again.",
      { code: "GOOGLE_NO_REFRESH_TOKEN" },
    );
  }
  const email = await gmailProfileEmail(tokens.access_token ?? "");
  await connectMailbox({
    provider: INTAKE_PROVIDERS.GMAIL,
    email,
    displayName: email,
    accessToken: tokens.access_token ?? "",
    refreshToken: tokens.refresh_token,
    tokenExpiresAt: tokenExpiryIso(tokens.expires_in),
    connectedBy: userId,
  });
  return rfqMailboxConnectedUrl();
};

export const disconnectRfqMailbox = async (userId: number) => {
  await withTransaction(async () => {
    await deleteIntakeMailbox();
    await auditMailbox(AUDIT_ACTIONS.MAILBOX_DISCONNECTED, userId);
  });
  Object.assign(lastIntakeCheck, {
    at: null,
    error: "",
    errorCode: "",
    counts: {},
  });
};

export const listRfqMailboxEmails = (query: ListPagingQuery) =>
  listIntakeEmails(query);
