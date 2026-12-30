import { createRequire } from "node:module";
import { getPool } from "../../db/_shared/index.js";

const XLSX = createRequire(import.meta.url)("xlsx") as {
  utils: {
    book_new: () => unknown;
    aoa_to_sheet: (rows: unknown[][]) => unknown;
    book_append_sheet: (book: unknown, sheet: unknown, name: string) => void;
  };
  write: (book: unknown, options: { type: "buffer"; bookType: "xlsx" }) => Buffer;
};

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
  html: string;
  sent_at: Date;
};

const outboxFor = async (accessToken: string, limit: number) => {
  const { rows } = await getPool().query<OutboxRow>(
    `SELECT id, to_email, subject, html, sent_at FROM mock_mail_outbox
     WHERE user_id = $1 ORDER BY id DESC LIMIT $2`,
    [Number(identityOf(accessToken)), limit],
  );
  return rows;
};

const isoDay = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);

const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const HEADINGS = ["Item", "Description", "Manufacturer", "Part No", "Qty", "Unit", "Currency"];

const spreadsheet = (name: string, rows: (string | number)[][]) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      HEADINGS,
      ...rows,
      [],
      [`Total items: ${rows.length}`],
    ]),
    "Items",
  );
  return {
    name,
    contentType: XLSX_TYPE,
    content: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
  };
};

type MockInvitation = {
  id: string;
  from: string;
  subject: string;
  body: string;
  attachments?: { name: string; contentType: string; content: Buffer }[];
};

const invitations = () => {
  const messages: MockInvitation[] = [
    {
      id: "mock-intake-1",
      from: "sourcing@falconpetro.example",
      subject:
        "Falcon Petroleum has invited you to participate in an event: PR10209001-RFQ6000159001-Valves and fittings",
      body: `Company: Falcon Petroleum Onshore; Buyer Email: buyer.one@falconpetro.example; Closing Date: ${isoDay(14)}; Closing Time: 14:00; Delivery Date: ${isoDay(60)}; Delivery Location: Ruwais; Delivery Address: Store 4, Ruwais Industrial Area`,
      attachments: [
        spreadsheet("RFQ6000159001 item list.xlsx", [
          [10, "Ball Valve Full Bore 2in 600#", "Cameron", "T31-2-600-RF", 4, "PCS", "USD"],
          [20, "Gate Valve 4in 300# Flanged", "Velan", "F10-3054C-02TY", 2, "PCS", "USD"],
          [30, "Spiral Wound Gasket 2in 300#", "Flexitallic", "CGI-2-300-SS316-GRPH", 25, "PCS", "USD"],
        ]),
      ],
    },
    {
      id: "mock-intake-2",
      from: "tenders@deltawater.example",
      subject:
        "Delta Water Authority has invited you to participate in an event: PR10209002-RFQ6000159002-Pump spares",
      body: `Buyer Email: buyer.two@deltawater.example; Closing Date: ${isoDay(9)}; Closing Time: 11:30; Delivery Location: Jebel Ali`,
      attachments: [
        spreadsheet("Pump spares.xlsx", [
          [1, "Mechanical Seal for NB 65-200", "Grundfos", "96416014", 6, "PCS", "AED"],
          [2, "Progressive Cavity Pump", "NETZSCH", "NM045BY01L06B", 1, "SET", "AED"],
        ]),
        {
          name: "drawings.zip",
          contentType: "application/zip",
          content: Buffer.from("PK test file"),
        },
      ],
    },
    {
      id: "mock-intake-3",
      from: "purchase@northernsteel.example",
      subject: "Enquiry for bearings",
      body: `Request for quotation. RFQ No: NS-2027-044; Customer: Northern Steel Works; Buyer Email: purchase@northernsteel.example; Closing Date: ${isoDay(20)}; Closing Time: 16:00\n\nPlease quote for:\n1. Deep Groove Ball Bearing 6205ZZ - 10 PCS\n2. Spherical Roller Bearing 22220 E - 2 PCS`,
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

/** The invitation as a MIME message, the form mail servers hand out. */
const rawInvitation = (message: ReturnType<typeof invitations>[number]) => {
  const boundary = "mock-boundary";
  const part = (headers: string[], body: string) =>
    [`--${boundary}`, ...headers, "", body].join("\r\n");
  return Buffer.from(
    [
      `Message-ID: <${message.id}@demo.example>`,
      `From: ${message.from}`,
      `To: ${MAILBOX_EMAIL}`,
      `Subject: ${message.subject}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      "",
      part(["Content-Type: text/plain; charset=utf-8"], message.body),
      ...(message.attachments ?? []).map((file) =>
        part(
          [
            `Content-Type: ${file.contentType}`,
            "Content-Transfer-Encoding: base64",
            `Content-Disposition: attachment; filename="${file.name}"`,
          ],
          file.content.toString("base64"),
        ),
      ),
      `--${boundary}--`,
      "",
    ].join("\r\n"),
  );
};

const findInvitation = (id: string) => {
  const message = invitations().find((entry) => entry.id === id);
  if (!message) throw new Error(`Test-mode mail has no message ${id}.`);
  return message;
};

const replyTo = (sent: OutboxRow) => ({
  id: `mock-reply-${sent.id}`,
  subject: `RE: ${sent.subject}`,
  body: {
    contentType: "text",
    content:
      "Thank you for your enquiry. We can supply the requested items; our quotation is attached. Delivery is 4 to 6 weeks and our offer stays valid for 30 days. (Simulated supplier reply.)",
  },
  conversationId: `mock-conversation-${sent.id}`,
  internetMessageId: `<mock-reply-${sent.id}@demo.example>`,
  receivedDateTime: sent.sent_at.toISOString(),
  from: { emailAddress: { address: sent.to_email } },
});

/** Code and a rough value in AED, so simulated prices are comparable. */
const MOCK_CURRENCIES: [string, number][] = [["USD", 3.67], ["EUR", 4], ["AED", 1]];

const unescapeHtml = (value: string) =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

/** A made-up quotation for the lines that were in the enquiry email. */
const quotationFor = (sent: OutboxRow) => {
  const lines = [...sent.html.matchAll(/<tr>((?:<td>.*?<\/td>)+)<\/tr>/gs)].map((row) =>
    [...(row[1] ?? "").matchAll(/<td>(.*?)<\/td>/gs)].map((cell) => unescapeHtml(cell[1] ?? "")),
  );
  // Each supplier quotes in another currency; every third leaves a price open.
  const [currency, rate] = MOCK_CURRENCIES[sent.id % MOCK_CURRENCIES.length]!;
  const price = (index: number) => ((380 + ((sent.id * 37 + index * 61) % 90)) / rate).toFixed(2);
  const priceOpen = (index: number) => sent.id % 3 === 0 && index > 0 && index === lines.length - 1;
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ["Item", "Product", "Qty", "Unit", "Unit price", "Currency", "Lead time (days)", "Deviation"],
      ...lines.map(([item, product, quantity, unit], index) => [
        item, product, quantity, unit,
        priceOpen(index) ? "" : price(index),
        currency,
        21 + ((sent.id * 11) % 30),
        priceOpen(index) ? "Price on request" : "",
      ]),
      [],
      ["Freight", (180 / rate).toFixed(2)],
      ["Duties and taxes", (95 / rate).toFixed(2)],
      ["Valid until", isoDay(30)],
      ["Delivery terms", "DAP"],
      ["Payment terms", "30 days"],
    ]),
    "Quotation",
  );
  return {
    "@odata.type": "#microsoft.graph.fileAttachment",
    name: "Quotation.xlsx",
    contentType: XLSX_TYPE,
    isInline: false,
    contentBytes: (XLSX.write(book, { type: "buffer", bookType: "xlsx" })).toString("base64"),
  };
};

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
    singleValueExtendedProperties?: { value: string }[];
  };
};

const saveToOutbox = async (accessToken: string, body: string) => {
  const { message } = JSON.parse(body) as SendMailBody;
  await getPool().query(
    `INSERT INTO mock_mail_outbox (user_id, to_email, subject, html, attachment_names, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      Number(identityOf(accessToken)),
      message.toRecipients[0]?.emailAddress.address ?? "",
      message.subject,
      message.body.content,
      (message.attachments ?? []).map((file) => file.name),
      message.singleValueExtendedProperties?.[0]?.value ?? "",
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
  if (path.startsWith("/me/messages?")) {
    const filter = new URLSearchParams(path.split("?")[1]).get("$filter") ?? "";
    const key = /ep\/value eq '([^']+)'/.exec(filter)?.[1] ?? "";
    const { rows } = await getPool().query<{ id: number }>(
      `SELECT id FROM mock_mail_outbox WHERE user_id = $1 AND idempotency_key = $2
       ORDER BY id LIMIT 1`,
      [Number(identityOf(accessToken)), key],
    );
    return {
      value: rows.map(({ id }) => ({
        id: `mock-sent-${id}`,
        conversationId: `mock-conversation-${id}`,
        internetMessageId: `<mock-sent-${id}@demo.example>`,
      })),
    };
  }
  if (path.startsWith("/me/mailFolders/inbox/")) {
    const filter = new URLSearchParams(path.split("?")[1]).get("$filter") ?? "";
    const since = Date.parse(filter.replace("receivedDateTime ge ", "")) || 0;
    return {
      value: (await outboxFor(accessToken, INBOX_LIMIT))
        .filter((sent) => sent.sent_at.getTime() >= since)
        .reverse()
        .map(replyTo),
    };
  }
  const reply = /^\/me\/messages\/mock-reply-(\d+)\/attachments$/.exec(path);
  if (reply) {
    const sent = (await outboxFor(accessToken, INBOX_LIMIT)).find(
      (row) => row.id === Number(reply[1]),
    );
    return { value: sent ? [quotationFor(sent)] : [] };
  }
  const single = /^\/users\/[^/]+\/messages\/([^/]+)\/(\$value|attachments)$/.exec(path);
  if (single) {
    const message = findInvitation(decodeURIComponent(single[1] ?? ""));
    if (single[2] === "$value") return rawInvitation(message);
    return {
      value: (message.attachments ?? []).map((file) => ({
        "@odata.type": "#microsoft.graph.fileAttachment",
        name: file.name,
        contentType: file.contentType,
        isInline: false,
        contentBytes: file.content.toString("base64"),
      })),
    };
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
  const [, id, attachment] =
    /\/messages\/([^/?]+)(?:\/attachments\/(\d+))?/.exec(path) ?? [];
  if (!id) {
    return { messages: invitations().map((message) => ({ id: message.id })) };
  }
  const message = findInvitation(decodeURIComponent(id));
  if (attachment) {
    return {
      data: message.attachments?.[Number(attachment)]?.content.toString("base64url"),
    };
  }
  if (path.endsWith("?format=raw")) {
    return { raw: rawInvitation(message).toString("base64url") };
  }
  return {
    id: message.id,
    internalDate: String(message.receivedAt.getTime()),
    payload: {
      mimeType: "multipart/mixed",
      headers: [
        { name: "Subject", value: message.subject },
        { name: "From", value: message.from },
      ],
      parts: [
        {
          mimeType: "text/plain",
          body: { data: Buffer.from(message.body).toString("base64url") },
        },
        ...(message.attachments ?? []).map((file, index) => ({
          mimeType: file.contentType,
          filename: file.name,
          headers: [{ name: "Content-Disposition", value: "attachment" }],
          body: { attachmentId: String(index) },
        })),
      ],
    },
  };
};
