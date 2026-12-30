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
  /** Arrived after the deadline the supplier was given. */
  isLate: boolean;
  /** The newer reply that replaces this one. */
  supersededBy: number | null;
  attachments: ReplyAttachment[];
};

export type ReplyAttachment = {
  id: number;
  fileName: string;
  /** nth file of this name from the supplier on this enquiry. */
  version: number;
  size: number;
  /** False when the file was refused; `note` says why. */
  saved: boolean;
  note: string;
};

export type SavedReplyFile = {
  fileName: string;
  contentType: string;
  size: number;
  hash: string;
  /** Empty when the file was refused. */
  storedName: string;
  note: string;
};

export type InboxFacts = {
  id: string;
  fromEmail: string;
  subject: string;
  bodyText: string;
  receivedAt: string | null;
};

/** A possible supplier reply that a person has to place. */
export type TriageItem = {
  id: number;
  userId: number;
  mailboxName: string;
  messageId: string;
  fromEmail: string;
  subject: string;
  bodyText: string;
  receivedAt: string | null;
  reason: string;
  candidateEnquiryIds: number[];
  status: "OPEN" | "LINKED" | "DISMISSED";
  attachments: ReplyAttachment[];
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
  /** Whole body as text, with its line breaks. */
  bodyText: string;
  receivedAt: string | null;
};

export type IntakeAttachment = {
  name: string;
  contentType: string;
  content: Buffer;
};

/** The parts of an email that are fetched only when it becomes an RFQ. */
export type IntakeMessageSource = {
  /** The email exactly as received (MIME). */
  raw: Buffer;
  attachments: IntakeAttachment[];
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
