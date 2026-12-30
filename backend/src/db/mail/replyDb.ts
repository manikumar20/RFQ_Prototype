import { getPool } from "../_shared/index.js";
import type {
  EnquiryReply,
  InboxFacts,
  ReplyAttachment,
  SavedReplyFile,
  TriageItem,
} from "../../types/mail.js";

const iso = (value: Date | null) => value?.toISOString() ?? null;

type AttachmentRow = {
  id: number;
  reply_id: number | null;
  triage_id: number | null;
  version: number;
  file_name: string;
  size: number;
  stored_name: string;
  note: string;
};

const mapAttachment = (row: AttachmentRow): ReplyAttachment => ({
  id: row.id,
  fileName: row.file_name,
  version: row.version,
  size: row.size,
  saved: Boolean(row.stored_name),
  note: row.note,
});

const attachmentsBy = async (column: "reply_id" | "triage_id", ids: number[]) => {
  const { rows } = await getPool().query<AttachmentRow>(
    `SELECT * FROM reply_attachments WHERE ${column} = ANY($1::int[]) ORDER BY id`,
    [ids],
  );
  const grouped = new Map<number, ReplyAttachment[]>();
  for (const row of rows) {
    const key = row[column]!;
    grouped.set(key, [...(grouped.get(key) ?? []), mapAttachment(row)]);
  }
  return grouped;
};

export const listRepliesForRfq = async (
  rfqId: number,
): Promise<Map<number, EnquiryReply[]>> => {
  const { rows } = await getPool().query<{
    id: number;
    enquiry_id: number;
    from_email: string;
    subject: string;
    body_text: string;
    ai_summary: string;
    received_at: Date | null;
    is_late: boolean;
    superseded_by: number | null;
  }>(
    `SELECT r.* FROM rfq_supplier_enquiry_replies r
     JOIN rfq_supplier_enquiries e ON e.id = r.enquiry_id
     WHERE e.rfq_id = $1
     ORDER BY r.received_at ASC NULLS LAST, r.id ASC`,
    [rfqId],
  );
  const files = await attachmentsBy("reply_id", rows.map((row) => row.id));
  const byEnquiry = new Map<number, EnquiryReply[]>();
  for (const row of rows) {
    byEnquiry.set(row.enquiry_id, [
      ...(byEnquiry.get(row.enquiry_id) ?? []),
      {
        id: row.id,
        enquiryId: row.enquiry_id,
        fromEmail: row.from_email,
        subject: row.subject,
        bodyText: row.body_text,
        aiSummary: row.ai_summary,
        receivedAt: iso(row.received_at),
        isLate: row.is_late,
        supersededBy: row.superseded_by,
        attachments: files.get(row.id) ?? [],
      },
    ]);
  }
  return byEnquiry;
};

export type ReplyTarget = {
  enquiryId: number;
  rfqId: number;
  internalId: string;
  supplierId: number;
  supplierName: string;
  toEmail: string;
  conversationId: string;
};

const TARGETS = `
  SELECT e.id, e.rfq_id, q.internal_id, e.supplier_id, s.name, e.to_email, e.conversation_id
  FROM rfq_supplier_enquiries e
  JOIN rfqs q ON q.id = e.rfq_id
  JOIN suppliers s ON s.id = e.supplier_id
  WHERE e.status = 'SENT'
`;

const targets = async (rest: string, values: unknown[]): Promise<ReplyTarget[]> => {
  const { rows } = await getPool().query<{
    id: number;
    rfq_id: number;
    internal_id: string;
    supplier_id: number;
    name: string;
    to_email: string;
    conversation_id: string;
  }>(`${TARGETS} ${rest}`, values);
  return rows.map((row) => ({
    enquiryId: row.id,
    rfqId: row.rfq_id,
    internalId: row.internal_id,
    supplierId: row.supplier_id,
    supplierName: row.name,
    toEmail: row.to_email,
    conversationId: row.conversation_id,
  }));
};

/** Enquiries sent from this user's mailbox; replies come back to it. */
export const listReplyTargets = (userId: number) =>
  targets("AND e.sent_by_user_id = $1 ORDER BY e.id DESC", [userId]);


/** True when this message is already stored, as a reply or in triage. */
export const isMessageKnown = async (messageId: string): Promise<boolean> => {
  const { rows } = await getPool().query(
    `SELECT 1 FROM rfq_supplier_enquiry_replies WHERE graph_message_id = $1
     UNION ALL SELECT 1 FROM reply_triage WHERE graph_message_id = $1 LIMIT 1`,
    [messageId],
  );
  return rows.length > 0;
};

/** Undefined when the message is already stored. */
export const insertReply = async (
  enquiryId: number,
  message: InboxFacts,
  linkedBy: number | null,
): Promise<number | undefined> => {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO rfq_supplier_enquiry_replies
       (enquiry_id, graph_message_id, from_email, subject, body_text, received_at, linked_by, is_late)
     VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7,
       -- Judged by the deadline of the version the supplier had at that moment.
       COALESCE($6::timestamptz > (
         SELECT deadline FROM rfq_enquiry_versions
         WHERE enquiry_id = $1 AND sent_at IS NOT NULL
         ORDER BY (sent_at <= $6::timestamptz) DESC, version DESC LIMIT 1
       ), FALSE))
     ON CONFLICT (graph_message_id) DO NOTHING RETURNING id`,
    [
      enquiryId,
      message.id,
      message.fromEmail,
      message.subject,
      message.bodyText,
      message.receivedAt,
      linkedBy,
    ],
  );
  return rows[0]?.id;
};

export const setReplySummary = async (replyId: number, summary: string) => {
  await getPool().query(
    "UPDATE rfq_supplier_enquiry_replies SET ai_summary = $2 WHERE id = $1",
    [replyId, summary],
  );
};

/**
 * The newest reply with files replaces the earlier ones. A later message
 * without files ("thank you") does not replace a quote that has files.
 */
export const refreshSuperseded = async (enquiryId: number) => {
  await getPool().query(
    `WITH replies AS (
       SELECT r.id, r.received_at,
         EXISTS (SELECT 1 FROM reply_attachments a WHERE a.reply_id = r.id AND a.stored_name <> '') AS has_files
       FROM rfq_supplier_enquiry_replies r WHERE r.enquiry_id = $1
     )
     UPDATE rfq_supplier_enquiry_replies r
     SET superseded_by = (
       SELECT newer.id FROM replies newer, replies own
       WHERE own.id = r.id AND (newer.received_at, newer.id) > (own.received_at, own.id)
         AND (newer.has_files OR NOT own.has_files)
       ORDER BY newer.received_at DESC, newer.id DESC LIMIT 1
     )
     WHERE r.enquiry_id = $1`,
    [enquiryId],
  );
};

export const insertReplyFiles = async (
  owner: { replyId: number } | { triageId: number },
  files: SavedReplyFile[],
) => {
  for (const file of files) {
    await getPool().query(
      `INSERT INTO reply_attachments
         (reply_id, triage_id, file_name, content_type, size, hash, stored_name, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        "replyId" in owner ? owner.replyId : null,
        "triageId" in owner ? owner.triageId : null,
        file.fileName,
        file.contentType,
        file.size,
        file.hash,
        file.storedName,
        file.note,
      ],
    );
  }
};

/** Numbers files of the same name from one supplier: 1 is the oldest. */
export const numberReplyFiles = async (enquiryId: number) => {
  await getPool().query(
    `UPDATE reply_attachments a SET version = numbered.version
     FROM (
       SELECT f.id, ROW_NUMBER() OVER (
         PARTITION BY LOWER(f.file_name) ORDER BY r.received_at NULLS LAST, r.id, f.id) AS version
       FROM reply_attachments f
       JOIN rfq_supplier_enquiry_replies r ON r.id = f.reply_id
       WHERE r.enquiry_id = $1
     ) numbered
     WHERE a.id = numbered.id AND a.version <> numbered.version`,
    [enquiryId],
  );
};

export const findReplyFile = async (id: number) => {
  const { rows } = await getPool().query<{
    file_name: string;
    stored_name: string;
    rfq_id: number | null;
    triage_user_id: number | null;
  }>(
    `SELECT a.file_name, a.stored_name, e.rfq_id, t.user_id AS triage_user_id
     FROM reply_attachments a
     LEFT JOIN rfq_supplier_enquiry_replies r ON r.id = a.reply_id
     LEFT JOIN rfq_supplier_enquiries e ON e.id = r.enquiry_id
     LEFT JOIN reply_triage t ON t.id = a.triage_id
     WHERE a.id = $1`,
    [id],
  );
  const row = rows[0];
  return (
    row && {
      fileName: row.file_name,
      storedName: row.stored_name,
      rfqId: row.rfq_id,
      triageUserId: row.triage_user_id,
    }
  );
};

export const insertTriage = async (
  userId: number,
  message: InboxFacts,
  reason: string,
  candidateIds: number[],
): Promise<number | undefined> => {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO reply_triage
       (user_id, graph_message_id, from_email, subject, body_text, received_at, reason, candidate_enquiry_ids)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (graph_message_id) DO NOTHING RETURNING id`,
    [
      userId,
      message.id,
      message.fromEmail,
      message.subject,
      message.bodyText,
      message.receivedAt,
      reason,
      candidateIds,
    ],
  );
  return rows[0]?.id;
};

type TriageRow = {
  id: number;
  user_id: number;
  mailbox_name: string;
  graph_message_id: string;
  from_email: string;
  subject: string;
  body_text: string;
  received_at: Date | null;
  reason: string;
  candidate_enquiry_ids: number[];
  status: TriageItem["status"];
};

const mapTriage = (row: TriageRow, attachments: ReplyAttachment[]): TriageItem => ({
  id: row.id,
  userId: row.user_id,
  mailboxName: row.mailbox_name,
  messageId: row.graph_message_id,
  fromEmail: row.from_email,
  subject: row.subject,
  bodyText: row.body_text,
  receivedAt: iso(row.received_at),
  reason: row.reason,
  candidateEnquiryIds: row.candidate_enquiry_ids,
  status: row.status,
  attachments,
});

/** Open items of one user's mailbox, or of every mailbox when userId is null. */
export const listOpenTriage = async (userId: number | null): Promise<TriageItem[]> => {
  const { rows } = await getPool().query<TriageRow>(
    `SELECT t.*, u.name AS mailbox_name FROM reply_triage t
     JOIN auth_users u ON u.id = t.user_id
     WHERE t.status = 'OPEN' AND ($1::int IS NULL OR t.user_id = $1)
     ORDER BY t.received_at NULLS LAST, t.id`,
    [userId],
  );
  const files = await attachmentsBy("triage_id", rows.map((row) => row.id));
  return rows.map((row) => mapTriage(row, files.get(row.id) ?? []));
};

export const countOpenTriage = async (userId: number | null): Promise<number> => {
  const { rows } = await getPool().query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM reply_triage
     WHERE status = 'OPEN' AND ($1::int IS NULL OR user_id = $1)`,
    [userId],
  );
  return rows[0]?.total ?? 0;
};

/** Locks the row, so two people cannot settle it twice. */
export const lockTriage = async (id: number): Promise<TriageItem | undefined> => {
  const { rows } = await getPool().query<TriageRow>(
    `SELECT t.*, u.name AS mailbox_name FROM reply_triage t
     JOIN auth_users u ON u.id = t.user_id WHERE t.id = $1 FOR UPDATE OF t`,
    [id],
  );
  return rows[0] && mapTriage(rows[0], []);
};

export const settleTriage = async (
  id: number,
  input: { status: "LINKED" | "DISMISSED"; replyId?: number; note: string; userId: number },
) => {
  await getPool().query(
    `UPDATE reply_triage SET status = $2, reply_id = $3, resolution_note = $4,
       resolved_by = $5, resolved_at = NOW() WHERE id = $1`,
    [id, input.status, input.replyId ?? null, input.note, input.userId],
  );
  if (input.replyId) {
    await getPool().query("UPDATE reply_attachments SET reply_id = $2 WHERE triage_id = $1", [
      id,
      input.replyId,
    ]);
  }
};
