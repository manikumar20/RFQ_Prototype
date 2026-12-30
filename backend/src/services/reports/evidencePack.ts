import fs from "node:fs/promises";
import JSZip from "jszip";
import { getPool } from "../../db/_shared/index.js";
import { storedFilePath } from "../rfq/documentFiles.js";

const cell = (value: unknown) => {
  const text = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  // A leading = + - @ would run as a formula in Excel.
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};

const AUDIT_COLUMNS = ["id", "at", "actor_email", "action", "entity_type", "entity_id", "data"];

const auditRows = async (rfqId: number) =>
  (
    await getPool().query(
      `SELECT id, to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS at,
         actor_email, action, entity_type, entity_id, data
       FROM audit_events WHERE rfq_id = $1 ORDER BY id`,
      [rfqId],
    )
  ).rows as Record<string, unknown>[];

export const auditCsv = async (rfqId: number) =>
  [AUDIT_COLUMNS, ...(await auditRows(rfqId)).map((row) => AUDIT_COLUMNS.map((key) => row[key]))]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");

/** One JSON file each; every query takes the RFQ id. */
const PARTS: Record<string, string> = {
  rfq: "SELECT * FROM rfqs WHERE id = $1",
  line_items: "SELECT * FROM rfq_line_items WHERE rfq_id = $1 ORDER BY id",
  field_evidence: "SELECT * FROM rfq_field_evidence WHERE rfq_id = $1 ORDER BY id",
  supplier_checks: "SELECT * FROM supplier_eligibility_results WHERE rfq_id = $1 ORDER BY id",
  approvals: "SELECT * FROM approval_tasks WHERE rfq_id = $1 ORDER BY id",
  approval_decisions:
    "SELECT d.* FROM approval_decisions d JOIN approval_tasks t ON t.id = d.task_id WHERE t.rfq_id = $1 ORDER BY d.id",
  enquiries:
    "SELECT e.supplier_id, v.* FROM rfq_enquiry_versions v JOIN rfq_supplier_enquiries e ON e.id = v.enquiry_id WHERE e.rfq_id = $1 ORDER BY v.id",
  replies:
    "SELECT p.* FROM rfq_supplier_enquiry_replies p JOIN rfq_supplier_enquiries e ON e.id = p.enquiry_id WHERE e.rfq_id = $1 ORDER BY p.id",
  quotes: `SELECT q.*, (SELECT jsonb_agg(l) FROM quote_lines l WHERE l.quote_id = q.id) AS lines
    FROM quotes q WHERE q.rfq_id = $1 ORDER BY q.id`,
  comparisons: "SELECT * FROM evaluations WHERE rfq_id = $1 ORDER BY id",
  awards: "SELECT * FROM awards WHERE rfq_id = $1 ORDER BY id",
};

/** Everything that shows how the RFQ went from source to award, as a ZIP. */
export const evidencePack = async (rfqId: number): Promise<Buffer> => {
  const zip = new JSZip();
  for (const [name, sql] of Object.entries(PARTS)) {
    zip.file(`${name}.json`, JSON.stringify((await getPool().query(sql, [rfqId])).rows, null, 2));
  }
  zip.file("audit.csv", await auditCsv(rfqId));
  const { rows: files } = await getPool().query<{ folder: string; id: number; name: string; stored: string }>(
    `SELECT 'documents' AS folder, id, file_name AS name, stored_name AS stored FROM rfq_documents WHERE rfq_id = $1
     UNION ALL
     SELECT 'replies', a.id, a.file_name, a.stored_name FROM reply_attachments a
     JOIN rfq_supplier_enquiry_replies p ON p.id = a.reply_id
     JOIN rfq_supplier_enquiries e ON e.id = p.enquiry_id WHERE e.rfq_id = $1`,
    [rfqId],
  );
  const missing: string[] = [];
  for (const file of files) {
    const path = `${file.folder}/${file.id}-${file.name.replace(/[\\/:*?"<>|]/g, "_")}`;
    const content = file.stored ? await fs.readFile(storedFilePath(file.stored)).catch(() => null) : null;
    if (content) zip.file(path, content);
    else missing.push(path);
  }
  if (missing.length) zip.file("missing-files.txt", missing.join("\n"));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
};
