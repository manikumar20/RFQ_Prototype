import { getPool } from "../_shared/index.js";
import type {
  EnquiryTerms,
  EnquiryVersion,
  EnquiryVersionStatus,
} from "../../types/sourcing.js";

type VersionRow = {
  id: number;
  enquiry_id: number;
  version: number;
  to_email: string;
  content: Partial<EnquiryVersion["content"]>;
  deadline: Date | null;
  terms: Partial<EnquiryTerms>;
  attachments: { name: string }[];
  content_hash: string;
  status: EnquiryVersionStatus;
  approval_task_id: number | null;
  created_by: number | null;
  created_at: Date;
  sent_at: Date | null;
};

export const EMPTY_TERMS: EnquiryTerms = {
  deliveryTerms: "",
  paymentTerms: "",
  quoteValidityDays: null,
  notes: "",
};

const mapVersion = (row: VersionRow): EnquiryVersion => ({
  id: row.id,
  enquiryId: row.enquiry_id,
  version: row.version,
  toEmail: row.to_email,
  // Version 1 of an old enquiry may have no stored content.
  content: { columns: [], rows: [], fixedColumnCount: 0, attachment: false, ...row.content },
  deadline: row.deadline?.toISOString() ?? null,
  terms: { ...EMPTY_TERMS, ...row.terms },
  attachments: row.attachments,
  contentHash: row.content_hash,
  status: row.status,
  approvalTaskId: row.approval_task_id,
  createdBy: row.created_by,
  createdAt: row.created_at.toISOString(),
  sentAt: row.sent_at?.toISOString() ?? null,
});

/** Every version on the RFQ, newest first. */
export const listEnquiryVersions = async (rfqId: number): Promise<EnquiryVersion[]> => {
  const { rows } = await getPool().query<VersionRow>(
    `SELECT v.* FROM rfq_enquiry_versions v
     JOIN rfq_supplier_enquiries e ON e.id = v.enquiry_id
     WHERE e.rfq_id = $1 ORDER BY v.enquiry_id, v.version DESC`,
    [rfqId],
  );
  return rows.map(mapVersion);
};

export const latestVersions = (versions: EnquiryVersion[]) => {
  const latest = new Map<number, EnquiryVersion>();
  for (const version of versions) {
    if (!latest.has(version.enquiryId)) latest.set(version.enquiryId, version);
  }
  return latest;
};

export type VersionContent = Pick<
  EnquiryVersion,
  "toEmail" | "content" | "deadline" | "terms" | "attachments" | "contentHash"
>;

const contentValues = (input: VersionContent) => [
  input.toEmail,
  JSON.stringify(input.content),
  input.deadline,
  JSON.stringify(input.terms),
  JSON.stringify(input.attachments),
  input.contentHash,
];

export const insertEnquiryVersion = async (
  enquiryId: number,
  version: number,
  input: VersionContent,
  userId: number,
): Promise<EnquiryVersion> => {
  const { rows } = await getPool().query<VersionRow>(
    `INSERT INTO rfq_enquiry_versions
       (enquiry_id, version, created_by, to_email, content, deadline, terms, attachments, content_hash)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8::jsonb, $9) RETURNING *`,
    [enquiryId, version, userId, ...contentValues(input)],
  );
  return mapVersion(rows[0]!);
};

export const updateDraftVersion = async (
  id: number,
  input: VersionContent,
  userId: number,
): Promise<EnquiryVersion> => {
  const { rows } = await getPool().query<VersionRow>(
    `UPDATE rfq_enquiry_versions
     SET created_by = $2, to_email = $3, content = $4::jsonb, deadline = $5,
       terms = $6::jsonb, attachments = $7::jsonb, content_hash = $8
     WHERE id = $1 AND status = 'DRAFT' RETURNING *`,
    [id, userId, ...contentValues(input)],
  );
  if (!rows[0]) throw new Error(`Enquiry version ${id} is not a draft.`);
  return mapVersion(rows[0]);
};

export const setVersionStatus = async (
  id: number,
  status: EnquiryVersionStatus,
  approvalTaskId?: number,
): Promise<void> => {
  await getPool().query(
    `UPDATE rfq_enquiry_versions
     SET status = $2, approval_task_id = COALESCE($3, approval_task_id),
       sent_at = CASE WHEN $2 = 'SENT' THEN NOW() ELSE sent_at END
     WHERE id = $1`,
    [id, status, approvalTaskId ?? null],
  );
};
