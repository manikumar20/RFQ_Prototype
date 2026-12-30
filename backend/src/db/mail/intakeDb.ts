import { tokenFitsMailMode } from "../../config/env.js";
import { INTAKE_EMAIL_STATUSES } from "../../services/mail/mailConstants.js";
import { getPool } from "../_shared/index.js";
import {
  pagingFromQuery,
  type ListPagingQuery,
  type PagedList,
} from "../_shared/paging.js";
import { openToken, sealToken } from "./tokenStore.js";
import type {
  IntakeEmail,
  IntakeEmailStatus,
  IntakeMailbox,
} from "../../types/mail.js";

const pool = getPool();

export const findIntakeEmail = async (
  provider: string,
  messageId: string,
): Promise<{ status: IntakeEmailStatus; attempts: number; note: string } | undefined> => {
  const { rows } = await pool.query<{
    status: IntakeEmailStatus;
    attempts: number | string;
    note: string;
  }>(
    `
      SELECT status, attempts, note
      FROM rfq_intake_emails
      WHERE provider = $1 AND message_id = $2
      LIMIT 1
    `,
    [provider, messageId],
  );
  const row = rows[0];
  return row
    ? { status: row.status, attempts: Number(row.attempts), note: row.note }
    : undefined;
};

/**
 * Where the next poll starts: the newest email already handled, or an older
 * FAILED one that still has retries left.
 */
export const intakeResumeFrom = async (
  provider: string,
  mailbox: string,
  maxAttempts: number,
): Promise<string | null> => {
  const { rows } = await pool.query<{ resume_from: Date | string | null }>(
    `
      SELECT LEAST(
        MAX(received_at),
        MIN(received_at) FILTER (WHERE status = '${INTAKE_EMAIL_STATUSES.FAILED}' AND attempts < $3)
      ) AS resume_from
      FROM rfq_intake_emails
      WHERE provider = $1 AND mailbox = $2
    `,
    [provider, mailbox, maxAttempts],
  );
  const value = rows[0]?.resume_from;
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
};

export const saveIntakeEmail = async (input: {
  provider: string;
  mailbox: string;
  messageId: string;
  subject: string;
  fromEmail: string;
  receivedAt: string | null;
  status: IntakeEmailStatus;
  rfqId: number | null;
  note: string;
}) => {
  await pool.query(
    `
      INSERT INTO rfq_intake_emails (
        provider,
        mailbox,
        message_id,
        subject,
        from_email,
        received_at,
        status,
        rfq_id,
        note
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (provider, message_id) DO UPDATE SET
        status = EXCLUDED.status,
        rfq_id = EXCLUDED.rfq_id,
        note = EXCLUDED.note,
        attempts = rfq_intake_emails.attempts + 1,
        updated_at = NOW()
    `,
    [
      input.provider,
      input.mailbox,
      input.messageId,
      input.subject,
      input.fromEmail,
      input.receivedAt,
      input.status,
      input.rfqId,
      input.note,
    ],
  );
};

type MailboxRow = {
  provider: string;
  email: string;
  display_name: string;
  access_token: string;
  refresh_token: string;
  token_expires_at: Date | string | null;
  connected_at: Date | string;
  connected_by_name: string | null;
};

const MAILBOX = "rfq_intake_mailbox";
/** The mailbox table holds a single row. */
const MAILBOX_ID = 1;

const toIso = (value: Date | string | null) => {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
};

export const getIntakeMailbox = async (): Promise<IntakeMailbox | undefined> => {
  const { rows } = await pool.query<MailboxRow>(
    `
      SELECT m.provider, m.email, m.display_name, m.access_token,
        m.refresh_token, m.token_expires_at, m.connected_at,
        u.name AS connected_by_name
      FROM rfq_intake_mailbox m
      LEFT JOIN auth_users u ON u.id = m.connected_by
      WHERE m.id = 1
    `,
  );
  const row = rows[0];
  if (!row) return undefined;
  const mailbox = {
    provider: row.provider,
    email: row.email,
    displayName: row.display_name,
    accessToken: openToken(MAILBOX, MAILBOX_ID, "access_token", row.access_token),
    refreshToken: openToken(MAILBOX, MAILBOX_ID, "refresh_token", row.refresh_token),
    tokenExpiresAt: toIso(row.token_expires_at),
    connectedAt: toIso(row.connected_at) ?? "",
    connectedByName: row.connected_by_name ?? "",
  };
  return tokenFitsMailMode(mailbox.accessToken) ? mailbox : undefined;
};

/** Connecting again (same or another account) replaces the stored mailbox. */
export const saveIntakeMailbox = async (input: {
  provider: string;
  email: string;
  displayName: string;
  accessToken: string;
  refreshToken: string;
  tokenExpiresAt: string;
  connectedBy: number;
}) => {
  await pool.query(
    `
      INSERT INTO rfq_intake_mailbox (
        id, provider, email, display_name, access_token, refresh_token,
        token_expires_at, connected_by, connected_at, updated_at
      )
      VALUES (1, $1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
      ON CONFLICT (id) DO UPDATE SET
        provider = EXCLUDED.provider,
        email = EXCLUDED.email,
        display_name = EXCLUDED.display_name,
        access_token = EXCLUDED.access_token,
        refresh_token = EXCLUDED.refresh_token,
        token_expires_at = EXCLUDED.token_expires_at,
        connected_by = EXCLUDED.connected_by,
        connected_at = NOW(),
        updated_at = NOW()
    `,
    [
      input.provider,
      input.email,
      input.displayName,
      sealToken(MAILBOX, MAILBOX_ID, "access_token", input.accessToken),
      sealToken(MAILBOX, MAILBOX_ID, "refresh_token", input.refreshToken),
      input.tokenExpiresAt,
      input.connectedBy,
    ],
  );
};

export const updateIntakeMailboxTokens = async (input: {
  accessToken: string;
  refreshToken: string;
  tokenExpiresAt: string;
}) => {
  await pool.query(
    `
      UPDATE rfq_intake_mailbox
      SET
        access_token = $1,
        refresh_token = CASE WHEN $2 <> '' THEN $2 ELSE refresh_token END,
        token_expires_at = $3,
        updated_at = NOW()
      WHERE id = 1
    `,
    [
      sealToken(MAILBOX, MAILBOX_ID, "access_token", input.accessToken),
      sealToken(MAILBOX, MAILBOX_ID, "refresh_token", input.refreshToken),
      input.tokenExpiresAt,
    ],
  );
};

export const deleteIntakeMailbox = async () => {
  await pool.query(`DELETE FROM rfq_intake_mailbox WHERE id = 1`);
};

/** Emails read from the mailbox, newest first; `status` narrows to one result. */
export const listIntakeEmails = async (
  query: ListPagingQuery,
): Promise<PagedList<IntakeEmail>> => {
  const { page, pageSize, offset } = pagingFromQuery(query);
  const status = (query.status ?? "").trim().toUpperCase();
  const { rows } = await pool.query<{
    id: number | string;
    provider: string;
    mailbox: string;
    subject: string;
    from_email: string;
    received_at: Date | string | null;
    status: IntakeEmailStatus;
    note: string;
    rfq_id: number | string | null;
    rfq_internal_id: string | null;
    rfq_number: string | null;
    doc_number: string | null;
    total: number | string;
  }>(
    `
      SELECT e.id, e.provider, e.mailbox, e.subject, e.from_email,
        e.received_at, e.status, e.note, e.rfq_id,
        r.internal_id AS rfq_internal_id,
        r.customer_rfq_number AS rfq_number,
        r.doc_number,
        COUNT(*) OVER () AS total
      FROM rfq_intake_emails e
      LEFT JOIN rfqs r ON r.id = e.rfq_id
      WHERE ($3 = '' OR e.status = $3)
      ORDER BY e.received_at DESC NULLS LAST, e.id DESC
      LIMIT $1 OFFSET $2
    `,
    [pageSize, offset, status],
  );
  return {
    items: rows.map((row) => ({
      id: Number(row.id),
      provider: row.provider,
      mailbox: row.mailbox,
      subject: row.subject,
      fromEmail: row.from_email,
      receivedAt: toIso(row.received_at),
      status: row.status,
      note: row.note,
      rfqId: row.rfq_id === null ? null : Number(row.rfq_id),
      rfqInternalId: row.rfq_internal_id ?? "",
      customerRfqNumber: row.rfq_number ?? "",
      docNumber: row.doc_number ?? "",
    })),
    total: Number(rows[0]?.total ?? 0),
    page,
    pageSize,
  };
};
