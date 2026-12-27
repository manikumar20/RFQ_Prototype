import type {
  GoogleStatePurpose,
  IntakeEmailStatus,
  IntakeProvider,
  IntakeSourceOrigin,
  MicrosoftStatePurpose,
} from "../../types/mail.js";

/**
 * The common RFQ mailbox. A Super Admin connects it from Incoming RFQs (OAuth
 * sign-in, stored in rfq_intake_mailbox); when nothing is connected there,
 * app-only credentials from env (RFQ_INTAKE_PROVIDER ...) are used instead.
 */
export const INTAKE_PROVIDERS = {
  MICROSOFT: "microsoft",
  GMAIL: "gmail",
} as const satisfies Record<string, IntakeProvider>;

/** SETTINGS: connected by a Super Admin; ENV: app credentials. */
export const INTAKE_SOURCE_ORIGINS = {
  SETTINGS: "settings",
  ENV: "env",
} as const satisfies Record<string, IntakeSourceOrigin>;

/** CREATED: new RFQ. EXISTING: RFQ No. / DOC No. already on an RFQ. */
export const INTAKE_EMAIL_STATUSES = {
  CREATED: "CREATED",
  EXISTING: "EXISTING",
  SKIPPED: "SKIPPED",
  FAILED: "FAILED",
} as const satisfies Record<string, IntakeEmailStatus>;

/** What a Microsoft sign-in is for: a user's own Outlook or the common RFQ mailbox. */
export const MICROSOFT_STATE_PURPOSES = {
  USER_MAILBOX: "ms_oauth",
  RFQ_MAILBOX: "rfq_mailbox_oauth",
} as const satisfies Record<string, MicrosoftStatePurpose>;

export const GOOGLE_STATE_PURPOSES = {
  RFQ_MAILBOX: "rfq_mailbox_google",
} as const satisfies Record<string, GoogleStatePurpose>;

/** Lifetime of a signed OAuth state (jsonwebtoken expiresIn). */
export const OAUTH_STATE_EXPIRES_IN = "10m";

/** Error codes that callers check to decide on a token refresh or reconnect. */
export const MAIL_ERROR_CODES = {
  MICROSOFT_GRAPH_UNAUTHORIZED: "MICROSOFT_GRAPH_UNAUTHORIZED",
  GMAIL_UNAUTHORIZED: "GMAIL_UNAUTHORIZED",
  RFQ_MAILBOX_RECONNECT: "RFQ_MAILBOX_RECONNECT",
} as const;

/** Refresh an access token this long before it expires. */
export const TOKEN_REFRESH_MARGIN_MS = 60_000;
/** Token lifetime assumed when the provider does not send expires_in. */
export const DEFAULT_TOKEN_TTL_SECONDS = 3600;
/** Most messages read from one mailbox per poll. */
export const MAILBOX_MAX_MESSAGES = 200;
/** Email body text is capped at this length for AI prompts. */
export const MAIL_BODY_MAX_CHARS = 8000;
