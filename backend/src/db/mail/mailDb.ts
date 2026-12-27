import { getPool } from "../_shared/index.js";
import {
  ENQUIRY_STATUSES,
  RFQ_ACTIVITY_TYPES,
} from "../../services/rfq/rfqConstants.js";
import { noteRfqActivity } from "../rfq/activityDb.js";
import type { EnquiryReply, MicrosoftAccount } from "../../types/mail.js";

const pool = getPool();

type AccountRow = {
  user_id: string | number;
  microsoft_id: string;
  email: string;
  display_name: string;
  access_token: string;
  refresh_token: string;
  token_expires_at: Date | string | null;
  last_inbox_sync_at: Date | string | null;
  connected_at: Date | string;
};

const toIso = (value: Date | string | null) => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
};

const mapAccount = (row: AccountRow): MicrosoftAccount => ({
  userId: Number(row.user_id),
  microsoftId: row.microsoft_id,
  email: row.email,
  displayName: row.display_name,
  accessToken: row.access_token,
  refreshToken: row.refresh_token,
  tokenExpiresAt: toIso(row.token_expires_at),
  lastInboxSyncAt: toIso(row.last_inbox_sync_at),
  connectedAt: toIso(row.connected_at) ?? "",
});

export const upsertMicrosoftAccount = async (input: {
  userId: number;
  microsoftId: string;
  email: string;
  displayName: string;
  accessToken: string;
  refreshToken: string;
  tokenExpiresAt: string;
}): Promise<MicrosoftAccount> => {
  await pool.query(
    `
      INSERT INTO user_microsoft_accounts (
        user_id,
        microsoft_id,
        email,
        display_name,
        access_token,
        refresh_token,
        token_expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (user_id) DO UPDATE SET
        microsoft_id = EXCLUDED.microsoft_id,
        email = EXCLUDED.email,
        display_name = EXCLUDED.display_name,
        access_token = EXCLUDED.access_token,
        refresh_token = COALESCE(NULLIF(EXCLUDED.refresh_token, ''), user_microsoft_accounts.refresh_token),
        token_expires_at = EXCLUDED.token_expires_at,
        updated_at = NOW()
    `,
    [
      input.userId,
      input.microsoftId,
      input.email,
      input.displayName,
      input.accessToken,
      input.refreshToken,
      input.tokenExpiresAt,
    ],
  );
  const saved = await findMicrosoftAccountByUserId(input.userId);
  if (!saved) {
    throw new Error("Microsoft account upsert did not return a row.");
  }
  return saved;
};

export const findMicrosoftAccountByUserId = async (
  userId: number,
): Promise<MicrosoftAccount | undefined> => {
  const { rows } = await pool.query<AccountRow>(
    `
      SELECT
        user_id,
        microsoft_id,
        email,
        display_name,
        access_token,
        refresh_token,
        token_expires_at,
        last_inbox_sync_at,
        connected_at
      FROM user_microsoft_accounts
      WHERE user_id = $1
    `,
    [userId],
  );
  return rows[0] ? mapAccount(rows[0]) : undefined;
};

export const listMicrosoftAccounts = async (): Promise<MicrosoftAccount[]> => {
  const { rows } = await pool.query<AccountRow>(
    `
      SELECT
        user_id,
        microsoft_id,
        email,
        display_name,
        access_token,
        refresh_token,
        token_expires_at,
        last_inbox_sync_at,
        connected_at
      FROM user_microsoft_accounts
    `,
  );
  return rows.map(mapAccount);
};

export const updateMicrosoftTokens = async (
  userId: number,
  accessToken: string,
  refreshToken: string,
  tokenExpiresAt: string,
) => {
  await pool.query(
    `
      UPDATE user_microsoft_accounts
      SET
        access_token = $2,
        refresh_token = COALESCE(NULLIF($3, ''), refresh_token),
        token_expires_at = $4,
        updated_at = NOW()
      WHERE user_id = $1
    `,
    [userId, accessToken, refreshToken, tokenExpiresAt],
  );
};

export const updateLastInboxSync = async (userId: number, at: string) => {
  await pool.query(
    `
      UPDATE user_microsoft_accounts
      SET last_inbox_sync_at = $2, updated_at = NOW()
      WHERE user_id = $1
    `,
    [userId, at],
  );
};

export const deleteMicrosoftAccount = async (userId: number) => {
  await pool.query(`DELETE FROM user_microsoft_accounts WHERE user_id = $1`, [
    userId,
  ]);
};

type ReplyRow = {
  id: string | number;
  enquiry_id: string | number;
  from_email: string;
  subject: string;
  body_text: string;
  ai_summary: string;
  received_at: Date | string | null;
};

const mapReply = (row: ReplyRow): EnquiryReply => ({
  id: Number(row.id),
  enquiryId: Number(row.enquiry_id),
  fromEmail: row.from_email,
  subject: row.subject,
  bodyText: row.body_text,
  aiSummary: row.ai_summary,
  receivedAt: toIso(row.received_at),
});

const rfqIdForEnquiry = async (enquiryId: number) => {
  const found = await pool.query<{ rfq_id: string | number }>(
    `SELECT rfq_id FROM rfq_supplier_enquiries WHERE id = $1`,
    [enquiryId],
  );
  return Number(found.rows[0]?.rfq_id ?? 0);
};

export const listRepliesForRfq = async (
  rfqId: number,
): Promise<Map<number, EnquiryReply[]>> => {
  const { rows } = await pool.query<ReplyRow>(
    `
      SELECT
        r.id,
        r.enquiry_id,
        r.from_email,
        r.subject,
        r.body_text,
        r.ai_summary,
        r.received_at
      FROM rfq_supplier_enquiry_replies r
      INNER JOIN rfq_supplier_enquiries e ON e.id = r.enquiry_id
      INNER JOIN rfqs q ON q.id = e.rfq_id
      WHERE e.rfq_id = $1
        AND lower(r.from_email) = lower(e.to_email)
        AND (
          r.subject ILIKE '%' || q.internal_id || '%'
          OR r.body_text ILIKE '%' || q.internal_id || '%'
          OR r.subject ILIKE '%#E' || e.id::text || '%'
          OR r.body_text ILIKE '%#E' || e.id::text || '%'
        )
      ORDER BY r.received_at ASC NULLS LAST, r.id ASC
    `,
    [rfqId],
  );
  const byEnquiry = new Map<number, EnquiryReply[]>();
  rows.forEach((row) => {
    const reply = mapReply(row);
    const current = byEnquiry.get(reply.enquiryId) ?? [];
    current.push(reply);
    byEnquiry.set(reply.enquiryId, current);
  });
  return byEnquiry;
};

export const insertEnquiryReply = async (input: {
  enquiryId: number;
  graphMessageId: string;
  fromEmail: string;
  subject: string;
  bodyText: string;
  aiSummary: string;
  receivedAt: string | null;
}): Promise<EnquiryReply | undefined> => {
  const { rows } = await pool.query<ReplyRow>(
    `
      INSERT INTO rfq_supplier_enquiry_replies (
        enquiry_id,
        graph_message_id,
        from_email,
        subject,
        body_text,
        ai_summary,
        received_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (graph_message_id) DO NOTHING
      RETURNING
        id,
        enquiry_id,
        from_email,
        subject,
        body_text,
        ai_summary,
        received_at
    `,
    [
      input.enquiryId,
      input.graphMessageId,
      input.fromEmail,
      input.subject,
      input.bodyText,
      input.aiSummary,
      input.receivedAt,
    ],
  );
  const row = rows[0];
  if (!row) return undefined;
  const saved = mapReply(row);
  const rfqId = await rfqIdForEnquiry(saved.enquiryId);
  if (rfqId) {
    await noteRfqActivity(
      rfqId,
      RFQ_ACTIVITY_TYPES.ENQUIRY_REPLY_RECEIVED,
      saved.fromEmail,
      null,
    );
  }
  return saved;
};

export type SentEnquiryMatch = {
  id: number;
  rfqId: number;
  internalId: string;
  conversationId: string;
  internetMessageId: string;
  toEmail: string;
};

export const listSentEnquiriesForUser = async (
  userId: number,
): Promise<SentEnquiryMatch[]> => {
  const { rows } = await pool.query<{
    id: string | number;
    rfq_id: string | number;
    internal_id: string;
    conversation_id: string;
    internet_message_id: string;
    to_email: string;
  }>(
    `
      SELECT
        e.id,
        e.rfq_id,
        q.internal_id,
        e.conversation_id,
        e.internet_message_id,
        e.to_email
      FROM rfq_supplier_enquiries e
      INNER JOIN rfqs q ON q.id = e.rfq_id
      WHERE e.sent_by_user_id = $1
        AND e.status = '${ENQUIRY_STATUSES.SENT}'
      ORDER BY e.sent_at DESC NULLS LAST, e.id DESC
    `,
    [userId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    rfqId: Number(row.rfq_id),
    internalId: row.internal_id ?? "",
    conversationId: row.conversation_id ?? "",
    internetMessageId: row.internet_message_id ?? "",
    toEmail: row.to_email ?? "",
  }));
};

export const markEnquirySentMail = async (
  enquiryId: number,
  input: {
    userId: number;
    toEmail: string;
    graphMessageId: string;
    conversationId: string;
    internetMessageId: string;
    /** Columns and rows actually emailed. */
    sentContent?: unknown;
  },
): Promise<void> => {
  await pool.query(
    `
      UPDATE rfq_supplier_enquiries
      SET
        status = '${ENQUIRY_STATUSES.SENT}',
        to_email = $2,
        sent_at = NOW(),
        sent_by_user_id = $3,
        graph_message_id = $4,
        conversation_id = $5,
        internet_message_id = $6,
        sent_content = $7::jsonb,
        updated_at = NOW()
      WHERE id = $1
    `,
    [
      enquiryId,
      input.toEmail,
      input.userId,
      input.graphMessageId,
      input.conversationId,
      input.internetMessageId,
      input.sentContent === undefined
        ? null
        : JSON.stringify(input.sentContent),
    ],
  );
  const rfqId = await rfqIdForEnquiry(enquiryId);
  const toEmail = input.toEmail;
  const userId = input.userId;
  if (!rfqId) return;
  await noteRfqActivity(
    rfqId,
    RFQ_ACTIVITY_TYPES.ENQUIRY_SENT,
    toEmail,
    userId,
  );
};
