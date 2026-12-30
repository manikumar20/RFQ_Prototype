import { tokenFitsMailMode } from "../../config/env.js";
import { getPool } from "../_shared/index.js";
import {
  ENQUIRY_STATUSES,
  RFQ_ACTIVITY_TYPES,
} from "../../services/rfq/rfqConstants.js";
import { noteRfqActivity } from "../rfq/activityDb.js";
import { openToken, sealToken } from "./tokenStore.js";
import type { MicrosoftAccount } from "../../types/mail.js";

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

const ACCOUNTS = "user_microsoft_accounts";

const mapAccount = (row: AccountRow): MicrosoftAccount => ({
  userId: Number(row.user_id),
  microsoftId: row.microsoft_id,
  email: row.email,
  displayName: row.display_name,
  accessToken: openToken(ACCOUNTS, Number(row.user_id), "access_token", row.access_token),
  refreshToken: openToken(ACCOUNTS, Number(row.user_id), "refresh_token", row.refresh_token),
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
      sealToken(ACCOUNTS, input.userId, "access_token", input.accessToken),
      sealToken(ACCOUNTS, input.userId, "refresh_token", input.refreshToken),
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
  const account = rows[0] && mapAccount(rows[0]);
  return account && tokenFitsMailMode(account.accessToken) ? account : undefined;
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
  return rows.map(mapAccount).filter((account) => tokenFitsMailMode(account.accessToken));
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
    [
      userId,
      sealToken(ACCOUNTS, userId, "access_token", accessToken),
      sealToken(ACCOUNTS, userId, "refresh_token", refreshToken),
      tokenExpiresAt,
    ],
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

const rfqIdForEnquiry = async (enquiryId: number) => {
  const found = await pool.query<{ rfq_id: string | number }>(
    `SELECT rfq_id FROM rfq_supplier_enquiries WHERE id = $1`,
    [enquiryId],
  );
  return Number(found.rows[0]?.rfq_id ?? 0);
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
