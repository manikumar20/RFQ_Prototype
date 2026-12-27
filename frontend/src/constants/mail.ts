/** Common RFQ mailbox (Super Admin): its invitation emails become RFQs. */
export type RfqMailboxProvider = "microsoft" | "gmail";

export const RFQ_MAILBOX_PROVIDERS = {
  MICROSOFT: "microsoft",
  GMAIL: "gmail",
} as const satisfies Record<string, RfqMailboxProvider>;

/** "settings": connected from Incoming RFQs; "env": server configuration. */
export type RfqMailboxOrigin = "settings" | "env";

export const RFQ_MAILBOX_ORIGINS = {
  SETTINGS: "settings",
  ENV: "env",
} as const satisfies Record<string, RfqMailboxOrigin>;

/** What the mailbox check did with one email. */
export type RfqIntakeStatus = "CREATED" | "EXISTING" | "SKIPPED" | "FAILED";

/** Query-string params the server adds when redirecting back after sign-in. */
export const MAIL_CONNECT_PARAMS = {
  MICROSOFT: "microsoft",
  MAILBOX: "mailbox",
} as const;

export type MailConnectResult = "connected" | "error";

export const MAIL_CONNECT_RESULTS = {
  CONNECTED: "connected",
  ERROR: "error",
} as const satisfies Record<string, MailConnectResult>;
