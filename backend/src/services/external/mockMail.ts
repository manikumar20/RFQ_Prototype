import { getPool } from "../../db/_shared/index.js";

/**
 * TEST MODE. Stands in for Microsoft Graph and Gmail with no network, so no
 * email can leave the app. Sent mail is kept in mock_mail_outbox, each sent
 * enquiry gets one simulated supplier reply, and the common RFQ mailbox holds
 * a few made-up customer invitations.
 */

const TOKEN_TTL_SECONDS = 3600;
const MAILBOX_IDENTITY = "mailbox";
const MAILBOX_EMAIL = "rfq-inbox@demo.example";
const INBOX_LIMIT = 25;
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

/** Identity is a user id, or MAILBOX_IDENTITY for the common RFQ mailbox. */
export const mockSignInCode = (userId: string | null) =>
  `mock-${userId ?? MAILBOX_IDENTITY}`;

export const mockTokens = (codeOrRefreshToken: string) => ({
  access_token: codeOrRefreshToken,
  refresh_token: codeOrRefreshToken,
  expires_in: TOKEN_TTL_SECONDS,
});

const identityOf = (accessToken: string) => accessToken.replace(/^mock-/, "");

type OutboxRow = {
  id: number;
  to_email: string;
  subject: string;
  sent_at: Date;
};

const outboxFor = async (accessToken: string, limit: number) => {
  const { rows } = await getPool().query<OutboxRow>(
    `SELECT id, to_email, subject, sent_at FROM mock_mail_outbox
     WHERE user_id = $1 ORDER BY id DESC LIMIT $2`,
    [Number(identityOf(accessToken)), limit],
  );
  return rows;
};

const isoDay = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);

const invitations = () => {
  const messages = [
    {
      id: "mock-intake-1",
      from: "sourcing@falconpetro.example",
      subject:
        "Falcon Petroleum has invited you to participate in an event: PR10209001-RFQ6000159001-Valves and fittings",
      body: `Company: Falcon Petroleum Onshore; Buyer Email: buyer.one@falconpetro.example; Closing Date: ${isoDay(14)}; Closing Time: 14:00; Delivery Date: ${isoDay(60)}; Delivery Location: Ruwais; Delivery Address: Store 4, Ruwais Industrial Area`,
    },
    {
      id: "mock-intake-2",
      from: "tenders@deltawater.example",
      subject:
        "Delta Water Authority has invited you to participate in an event: PR10209002-RFQ6000159002-Pump spares",
      body: `Buyer Email: buyer.two@deltawater.example; Closing Date: ${isoDay(9)}; Closing Time: 11:30; Delivery Location: Jebel Ali`,
    },
    {
      id: "mock-intake-3",
      from: "purchase@northernsteel.example",
      subject: "Enquiry for bearings",
      body: `Request for quotation. RFQ No: NS-2027-044; Customer: Northern Steel Works; Buyer Email: purchase@northernsteel.example; Closing Date: ${isoDay(20)}; Closing Time: 16:00`,
    },
    {
      id: "mock-intake-4",
      from: "news@industrydigest.example",
      subject: "Your weekly industry digest",
      body: "Top stories this week.",
    },
    {
      id: "mock-intake-5",
      from: "sourcing@falconpetro.example",
      subject: "Event cancelled: RFQ6000158000",
      body: "This event has been cancelled.",
    },
  ];
  return messages.map((message, index) => ({
    ...message,
    receivedAt: new Date(Date.now() - (messages.length - index) * MINUTE_MS),
  }));
};

const replyTo = (sent: OutboxRow) => ({
  id: `mock-reply-${sent.id}`,
  subject: `RE: ${sent.subject}`,
  body: {
    contentType: "text",
    content:
      "Thank you for your enquiry. We can supply the requested items and will send a full quotation. Delivery is 4 to 6 weeks and our offer stays valid for 30 days. (Simulated supplier reply.)",
  },
  conversationId: `mock-conversation-${sent.id}`,
  internetMessageId: `<mock-reply-${sent.id}@demo.example>`,
  receivedDateTime: sent.sent_at.toISOString(),
  from: { emailAddress: { address: sent.to_email } },
});

const signedInUser = async (accessToken: string) => {
  const identity = identityOf(accessToken);
  if (identity === MAILBOX_IDENTITY) {
    return { id: accessToken, displayName: "Common RFQ mailbox (test)", mail: MAILBOX_EMAIL };
  }
  const { rows } = await getPool().query<{ name: string; email: string }>(
    "SELECT name, email FROM auth_users WHERE id = $1",
    [Number(identity)],
  );
  return {
    id: accessToken,
    displayName: rows[0]?.name ?? "",
    mail: rows[0]?.email ?? "",
  };
};

type SendMailBody = {
  message: {
    subject: string;
    body: { content: string };
    toRecipients: { emailAddress: { address: string } }[];
    attachments?: { name: string }[];
  };
};

const saveToOutbox = async (accessToken: string, body: string) => {
  const { message } = JSON.parse(body) as SendMailBody;
  await getPool().query(
    `INSERT INTO mock_mail_outbox (user_id, to_email, subject, html, attachment_names)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      Number(identityOf(accessToken)),
      message.toRecipients[0]?.emailAddress.address ?? "",
      message.subject,
      message.body.content,
      (message.attachments ?? []).map((file) => file.name),
    ],
  );
};

export const mockGraph = async (
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<unknown> => {
  if (path === "/me") return signedInUser(accessToken);
  if (path === "/me/sendMail") {
    await saveToOutbox(accessToken, String(init.body));
    return undefined;
  }
  if (path.startsWith("/me/mailFolders/sentItems/")) {
    return {
      value: (await outboxFor(accessToken, 8)).map((sent) => ({
        id: `mock-sent-${sent.id}`,
        subject: sent.subject,
        conversationId: `mock-conversation-${sent.id}`,
        internetMessageId: `<mock-sent-${sent.id}@demo.example>`,
      })),
    };
  }
  if (path.startsWith("/me/mailFolders/inbox/")) {
    return { value: (await outboxFor(accessToken, INBOX_LIMIT)).map(replyTo) };
  }
  if (path.startsWith("/users/")) {
    return {
      value: invitations().map((message) => ({
        id: message.id,
        subject: message.subject,
        body: { contentType: "text", content: message.body },
        receivedDateTime: message.receivedAt.toISOString(),
        from: { emailAddress: { address: message.from } },
      })),
    };
  }
  throw new Error(`Test-mode mail has no answer for ${path}.`);
};

export const mockGmail = async (path: string): Promise<unknown> => {
  if (path.endsWith("/profile")) return { emailAddress: MAILBOX_EMAIL };
  const messages = invitations();
  const id = /\/messages\/([^?]+)/.exec(path)?.[1];
  if (!id) return { messages: messages.map((message) => ({ id: message.id })) };
  const message = messages.find((entry) => entry.id === decodeURIComponent(id));
  if (!message) throw new Error(`Test-mode Gmail has no message ${id}.`);
  return {
    id: message.id,
    internalDate: String(message.receivedAt.getTime()),
    payload: {
      mimeType: "text/plain",
      headers: [
        { name: "Subject", value: message.subject },
        { name: "From", value: message.from },
      ],
      body: { data: Buffer.from(message.body).toString("base64url") },
    },
  };
};
