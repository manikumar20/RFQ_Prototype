export type MicrosoftAccount = {
  userId: number;
  microsoftId: string;
  email: string;
  displayName: string;
  accessToken: string;
  refreshToken: string;
  tokenExpiresAt: string | null;
  lastInboxSyncAt: string | null;
  connectedAt: string;
};

export type MicrosoftAccountPublic = {
  connected: boolean;
  email: string;
  displayName: string;
  connectedAt: string | null;
};

export type EnquiryReply = {
  id: number;
  enquiryId: number;
  fromEmail: string;
  subject: string;
  bodyText: string;
  aiSummary: string;
  receivedAt: string | null;
};

/** CREATED: new RFQ. EXISTING: RFQ No. / DOC No. already on an RFQ. */
export type IntakeEmailStatus = "CREATED" | "EXISTING" | "SKIPPED" | "FAILED";

export type IntakeProvider = "microsoft" | "gmail";

/** "settings": connected by a Super Admin; "env": app credentials. */
export type IntakeSourceOrigin = "settings" | "env";

export type MicrosoftStatePurpose = "ms_oauth" | "rfq_mailbox_oauth";

export type GoogleStatePurpose = "rfq_mailbox_google";

/** One email read from the common RFQ mailbox, whichever provider it came from. */
export type IntakeMessage = {
  id: string;
  subject: string;
  fromEmail: string;
  bodyText: string;
  receivedAt: string | null;
};

/** Common RFQ mailbox connected from Settings by a Super Admin. */
export type IntakeMailbox = {
  provider: string;
  email: string;
  displayName: string;
  accessToken: string;
  refreshToken: string;
  tokenExpiresAt: string | null;
  connectedAt: string;
  connectedByName: string;
};

export type IntakeEmail = {
  id: number;
  provider: string;
  mailbox: string;
  subject: string;
  fromEmail: string;
  receivedAt: string | null;
  status: IntakeEmailStatus;
  note: string;
  rfqId: number | null;
  rfqInternalId: string;
  customerRfqNumber: string;
  docNumber: string;
};
