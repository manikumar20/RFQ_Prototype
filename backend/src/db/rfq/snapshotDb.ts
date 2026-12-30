import { getPool } from "../_shared/index.js";
import type { RfqSourceSnapshot, SourceAttachment } from "../../types/rfq.js";

type SnapshotRow = {
  id: number;
  relation: RfqSourceSnapshot["relation"];
  source: RfqSourceSnapshot["source"];
  provider: string;
  raw_reference: string;
  raw_stored_name: string;
  hash: string;
  subject: string;
  from_address: string;
  attachments: SourceAttachment[];
  received_at: Date | null;
  captured_at: Date;
};

const mapSnapshot = (row: SnapshotRow): RfqSourceSnapshot => ({
  id: row.id,
  relation: row.relation,
  source: row.source,
  provider: row.provider,
  rawReference: row.raw_reference,
  hash: row.hash,
  subject: row.subject,
  fromAddress: row.from_address,
  attachments: row.attachments,
  hasRawFile: Boolean(row.raw_stored_name),
  receivedAt: row.received_at?.toISOString() ?? null,
  capturedAt: row.captured_at.toISOString(),
});

export type SnapshotInput = {
  rfqId: number;
  relation: RfqSourceSnapshot["relation"];
  source: RfqSourceSnapshot["source"];
  provider?: string;
  rawReference: string;
  rawStoredName?: string;
  hash: string;
  subject?: string;
  fromAddress?: string;
  bodyText?: string;
  bodyHash?: string;
  attachments?: SourceAttachment[];
  receivedAt?: string | null;
};

/** Rows can never be changed afterwards; the database refuses it. */
export const insertSourceSnapshot = async (
  input: SnapshotInput,
): Promise<number> => {
  const { rows } = await getPool().query<{ id: number }>(
    `
      INSERT INTO rfq_source_snapshots (
        rfq_id, relation, source, provider, raw_reference, raw_stored_name,
        hash, subject, from_address, body_text, body_hash, attachments, received_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13)
      RETURNING id
    `,
    [
      input.rfqId,
      input.relation,
      input.source,
      input.provider ?? "",
      input.rawReference,
      input.rawStoredName ?? "",
      input.hash,
      input.subject ?? "",
      input.fromAddress ?? "",
      input.bodyText ?? "",
      input.bodyHash ?? "",
      JSON.stringify(input.attachments ?? []),
      input.receivedAt ?? null,
    ],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error("Failed to save the RFQ source.");
  return id;
};

export const listSourceSnapshots = async (
  rfqId: number,
): Promise<RfqSourceSnapshot[]> => {
  const { rows } = await getPool().query<SnapshotRow>(
    `SELECT * FROM rfq_source_snapshots WHERE rfq_id = $1 ORDER BY id`,
    [rfqId],
  );
  return rows.map(mapSnapshot);
};

/** Stored file name of the raw email, or undefined when there is none. */
export const findRawEmailFile = async (
  rfqId: number,
  snapshotId: number,
): Promise<string | undefined> => {
  const { rows } = await getPool().query<{ raw_stored_name: string }>(
    `SELECT raw_stored_name FROM rfq_source_snapshots WHERE rfq_id = $1 AND id = $2`,
    [rfqId, snapshotId],
  );
  return rows[0]?.raw_stored_name || undefined;
};

/** The RFQ an email was already recorded on, if any. */
export const findRfqIdByReference = async (
  source: RfqSourceSnapshot["source"],
  provider: string,
  rawReference: string,
): Promise<number | undefined> => {
  const { rows } = await getPool().query<{ rfq_id: number }>(
    `SELECT rfq_id FROM rfq_source_snapshots WHERE source = $1 AND provider = $2 AND raw_reference = $3`,
    [source, provider, rawReference],
  );
  return rows[0]?.rfq_id;
};
