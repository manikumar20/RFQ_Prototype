import {
  DEFAULT_PAGE_SIZE,
  getPool,
  withTransaction,
} from "../../db/_shared/index.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../../types/audit.js";
import { recordAudit } from "../audit/auditDb.js";
import {
  DOCUMENT_EXTRACTION_STATUSES,
  LINE_ITEM_ACTIVE_STATUSES,
  LINE_ITEM_INACTIVE_REASONS,
  PRODUCT_MATCHING_JOB_STATUSES,
  RFQ_ACTIVITY_TYPES,
  RFQ_SOURCES,
  RFQ_ACTIVE_STATUSES,
  RFQ_STATUSES,
} from "../../services/rfq/rfqConstants.js";
import { withManufacturerOptions } from "../../services/rfq/lineManufacturers.js";
import { listProductMatchesForLines } from "./productMatchDb.js";
import {
  listEnquiriesForRfq,
  listSupplierMatchesForLines,
} from "./supplierMatchDb.js";
import { listRfqActivity, noteRfqActivity } from "./activityDb.js";
import type { ExtractionTokenUsage } from "../../services/rfq/extractionTokens.js";
import type {
  ExtraFieldValue,
  LineExtraFields,
  TemplateField,
} from "../../types/templates.js";
import type {
  DocumentExtractionStatus,
  LineItemInactiveReason,
  LineItemStatus,
  LineManufacturerOption,
  EmailRfqInput,
  ProductMatchingJobStatus,
  Rfq,
  RfqDetail,
  RfqDocument,
  RfqHeaderInput,
  RfqLineItem,
  RfqLineItemInput,
  RfqListQuery,
  RfqListResult,
  RfqSource,
  RfqStatus,
  RfqStatusEvent,
} from "../../types/rfq.js";

const pool = getPool();

type RfqRow = {
  id: string | number;
  internal_id: string;
  customer_rfq_number: string;
  customer_name: string;
  company_name: string;
  delivery_address: string;
  received_date: Date | string | null;
  closing_date: Date | string | null;
  closing_time: string;
  delivery_date: Date | string | null;
  doc_number: string;
  buyer_email: string;
  delivery_location: string;
  email_subject: string;
  email_received_at: Date | string | null;
  assigned_user_id: string | number | null;
  assigned_user_name: string | null;
  assigned_at: Date | string | null;
  assigned_by_name: string | null;
  created_by_name: string | null;
  status: RfqStatus;
  product_matching_status: ProductMatchingJobStatus;
  source: RfqSource;
  created_at: Date | string;
  last_activity_at: Date | string | null;
  token_usage: string | number | null;
  token_cost: string | number | null;
  active_line_count: string | number | null;
  inactive_line_count: string | number | null;
  template_id: string | number | null;
  template_name: string | null;
  template_snapshot: TemplateField[] | null;
  header_fields: Record<string, ExtraFieldValue> | null;
};

type LineItemRow = {
  id: string | number;
  rfq_id: string | number;
  customer_item_number: string;
  description: string;
  product_name: string;
  manufacturer: string;
  manufacturers: LineManufacturerOption[] | string | null;
  part_number: string;
  quantity: string;
  unit_of_measure: string;
  currency: string;
  technical_specification: string;
  status: LineItemStatus;
  is_draft: boolean;
  source_document_id: string | number | null;
  parent_line_id: string | number | null;
  is_active: boolean;
  inactive_reason: LineItemInactiveReason | "";
  superseded_by: string | number | null;
  deactivated_at: Date | string | null;
  extra_fields: LineExtraFields | null;
  created_at: Date | string;
};

const toIsoDate = (value: Date | string | null): string | null => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value.slice(0, 10);
};

const toIsoDateTime = (value: Date | string | null): string | null => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
};

const toCount = (value: string | number | null | undefined) => {
  if (value === null || value === undefined || value === "") return null;
  const count = Number(value);
  return Number.isFinite(count) ? count : null;
};

const mapRfq = (row: RfqRow): Rfq => ({
  id: Number(row.id),
  internalId: row.internal_id,
  customerRfqNumber: row.customer_rfq_number,
  customer: row.customer_name,
  companyName: row.company_name ?? "",
  deliveryAddress: row.delivery_address ?? "",
  receivedDate: toIsoDate(row.received_date),
  closingDate: toIsoDate(row.closing_date),
  closingTime: row.closing_time ?? "",
  deliveryDate: toIsoDate(row.delivery_date),
  docNumber: row.doc_number ?? "",
  buyerEmail: row.buyer_email ?? "",
  deliveryLocation: row.delivery_location ?? "",
  emailSubject: row.email_subject ?? "",
  emailReceivedAt: toIsoDateTime(row.email_received_at),
  assignedUserId:
    row.assigned_user_id === null || row.assigned_user_id === undefined
      ? null
      : Number(row.assigned_user_id),
  assignedUserName: row.assigned_user_name,
  assignedAt: toIsoDateTime(row.assigned_at),
  assignedByName: row.assigned_by_name,
  createdByName: row.created_by_name,
  status: row.status,
  productMatchingStatus:
    row.product_matching_status ?? PRODUCT_MATCHING_JOB_STATUSES.NONE,
  source: row.source,
  createdAt: toIsoDateTime(row.created_at) ?? "",
  updatedAt:
    toIsoDateTime(row.last_activity_at) ?? toIsoDateTime(row.created_at) ?? "",
  tokenUsage: toCount(row.token_usage),
  tokenCost: toCount(row.token_cost),
  activeLineCount: toCount(row.active_line_count) ?? 0,
  inactiveLineCount: toCount(row.inactive_line_count) ?? 0,
  templateId: toCount(row.template_id),
  templateName: row.template_name ?? "",
  templateFields: Array.isArray(row.template_snapshot)
    ? row.template_snapshot
    : [],
  headerFields:
    row.header_fields && typeof row.header_fields === "object"
      ? row.header_fields
      : {},
});

const mapLineItem = (row: LineItemRow): RfqLineItem => {
  const stored = Array.isArray(row.manufacturers) ? row.manufacturers : [];
  const mapped = withManufacturerOptions({
    manufacturers: stored,
    manufacturer: row.manufacturer ?? "",
    partNumber: row.part_number ?? "",
  });
  return {
    id: Number(row.id),
    rfqId: Number(row.rfq_id),
    customerItemNumber: row.customer_item_number,
    description: row.description,
    productName: row.product_name ?? "",
    manufacturers: mapped.manufacturers,
    manufacturer: mapped.manufacturer,
    partNumber: mapped.partNumber,
    quantity: row.quantity,
    unitOfMeasure: row.unit_of_measure,
    currency: row.currency,
    technicalSpecification: row.technical_specification,
    status: row.status,
    isDraft: Boolean(row.is_draft),
    sourceDocumentId:
      row.source_document_id === null || row.source_document_id === undefined
        ? null
        : Number(row.source_document_id),
    parentLineId:
      row.parent_line_id === null || row.parent_line_id === undefined
        ? null
        : Number(row.parent_line_id),
    isActive: row.is_active !== false,
    inactiveReason: row.inactive_reason ?? "",
    supersededBy:
      row.superseded_by === null || row.superseded_by === undefined
        ? null
        : Number(row.superseded_by),
    deactivatedAt: toIsoDateTime(row.deactivated_at),
    extraFields:
      row.extra_fields && typeof row.extra_fields === "object"
        ? row.extra_fields
        : {},
    createdAt: toIsoDateTime(row.created_at) ?? "",
    productMatches: [],
    supplierMatches: [],
  };
};

const withLineMatches = async (
  items: RfqLineItem[],
): Promise<RfqLineItem[]> => {
  const ids = items.map((item) => item.id);
  const [productMatches, supplierMatches] = await Promise.all([
    listProductMatchesForLines(ids),
    listSupplierMatchesForLines(ids),
  ]);
  return items.map((item) => ({
    ...item,
    productMatches: productMatches.get(item.id) ?? [],
    supplierMatches: supplierMatches.get(item.id) ?? [],
  }));
};

const lastActivityExpr = `GREATEST(
  r.updated_at,
  (SELECT MAX(li.updated_at) FROM rfq_line_items li
    WHERE li.rfq_id = r.id AND li.is_draft = FALSE),
  (SELECT MAX(d.uploaded_at) FROM rfq_documents d
    WHERE d.rfq_id = r.id AND d.is_draft = FALSE),
  (SELECT MAX(pm.updated_at) FROM rfq_line_item_product_matches pm
    JOIN rfq_line_items li ON li.id = pm.rfq_line_item_id
    WHERE li.rfq_id = r.id AND li.is_draft = FALSE),
  (SELECT MAX(sm.updated_at) FROM rfq_line_item_supplier_matches sm
    JOIN rfq_line_items li ON li.id = sm.rfq_line_item_id
    WHERE li.rfq_id = r.id AND li.is_draft = FALSE),
  (SELECT MAX(GREATEST(e.updated_at, e.sent_at)) FROM rfq_supplier_enquiries e
    WHERE e.rfq_id = r.id),
  (SELECT MAX(COALESCE(rp.received_at, rp.created_at))
    FROM rfq_supplier_enquiry_replies rp
    JOIN rfq_supplier_enquiries e ON e.id = rp.enquiry_id
    WHERE e.rfq_id = r.id)
)`;

const rfqSelect = `
  SELECT
    r.id,
    r.internal_id,
    r.customer_rfq_number,
    r.customer_name,
    r.company_name,
    r.delivery_address,
    r.received_date,
    r.closing_date,
    r.closing_time,
    r.delivery_date,
    r.doc_number,
    r.buyer_email,
    r.delivery_location,
    r.email_subject,
    r.email_received_at,
    r.assigned_user_id,
    u.name AS assigned_user_name,
    r.assigned_at,
    assigner.name AS assigned_by_name,
    creator.name AS created_by_name,
    r.status,
    r.product_matching_status,
    r.source,
    r.created_at,
    ${lastActivityExpr} AS last_activity_at,
    (
      SELECT SUM(a.token_usage)
      FROM rfq_activity_logs a
      WHERE a.rfq_id = r.id AND a.token_usage IS NOT NULL
    ) AS token_usage,
    (
      SELECT SUM(a.token_cost)
      FROM rfq_activity_logs a
      WHERE a.rfq_id = r.id AND a.token_cost IS NOT NULL
    ) AS token_cost,
    (
      SELECT COUNT(*)::int
      FROM rfq_line_items li
      WHERE li.rfq_id = r.id AND li.is_draft = FALSE AND li.is_active = TRUE
    ) AS active_line_count,
    (
      SELECT COUNT(*)::int
      FROM rfq_line_items li
      WHERE li.rfq_id = r.id AND li.is_draft = FALSE AND li.is_active = FALSE
    ) AS inactive_line_count,
    r.template_id,
    tpl.name AS template_name,
    r.template_snapshot,
    r.header_fields
  FROM rfqs r
  LEFT JOIN auth_users u ON u.id = r.assigned_user_id
  LEFT JOIN auth_users assigner ON assigner.id = r.assigned_by
  LEFT JOIN auth_users creator ON creator.id = r.created_by
  LEFT JOIN line_item_templates tpl ON tpl.id = r.template_id
`;

const lineItemSelect = `
  SELECT
    id,
    rfq_id,
    customer_item_number,
    description,
    product_name,
    manufacturer,
    manufacturers,
    part_number,
    quantity,
    unit_of_measure,
    currency,
    technical_specification,
    status,
    is_draft,
    source_document_id,
    parent_line_id,
    is_active,
    inactive_reason,
    superseded_by,
    deactivated_at,
    extra_fields,
    created_at
  FROM rfq_line_items
`;

/** First status event and audit entry of a new RFQ. */
const recordCreated = async (rfq: Rfq, createdBy: number | null) => {
  await pool.query(
    `INSERT INTO rfq_status_events (rfq_id, status) VALUES ($1, $2)`,
    [rfq.id, rfq.status],
  );
  await recordAudit({
    actorId: createdBy,
    action: AUDIT_ACTIONS.RFQ_CREATED,
    entityType: AUDIT_ENTITIES.RFQ,
    entityId: rfq.id,
    rfqId: rfq.id,
    data: {
      internalId: rfq.internalId,
      customerRfqNumber: rfq.customerRfqNumber,
      docNumber: rfq.docNumber,
      source: rfq.source,
    },
  });
};

/** Run it inside withTransaction() together with the source snapshot. */
export const insertRfq = async (
  input: RfqHeaderInput,
  createdBy: number,
): Promise<Rfq> => {
  const { rows } = await pool.query<{ id: string | number }>(
    `
      INSERT INTO rfqs (
        internal_id,
        customer_rfq_number,
        customer_name,
        company_name,
        delivery_address,
        received_date,
        closing_date,
        delivery_date,
        doc_number,
        email_received_at,
        assigned_user_id,
        status,
        source,
        created_by,
        closing_time,
        buyer_email,
        delivery_location
      )
      VALUES (
        'RFQ-' || nextval('rfq_internal_id'),
        $1, $2, $3, $4, $5, $6, $7, $8,
        COALESCE(($5::date + CURRENT_TIME)::timestamptz, NOW()),
        NULL,
        '${RFQ_ACTIVE_STATUSES.NEW}',
        '${RFQ_SOURCES.MANUAL}',
        $9, $10, $11, $12
      )
      RETURNING id
    `,
    [
      input.customerRfqNumber.trim(),
      input.customer.trim(),
      input.companyName.trim(),
      input.deliveryAddress.trim(),
      input.receivedDate.trim() || null,
      input.closingDate.trim() || null,
      input.deliveryDate.trim() || null,
      input.docNumber.trim(),
      createdBy,
      input.closingTime.trim(),
      input.buyerEmail.trim(),
      input.deliveryLocation.trim(),
    ],
  );

  const createdId = Number(rows[0]?.id);
  const created = Number.isInteger(createdId)
    ? await findRfqById(createdId)
    : undefined;
  if (!created) {
    throw new Error("Failed to create RFQ.");
  }
  await recordCreated(created, createdBy);
  await noteRfqActivity(
    created.id,
    RFQ_ACTIVITY_TYPES.RFQ_CREATED,
    created.internalId,
    createdBy,
  );
  return created;
};

export const findRfqById = async (rfqId: number): Promise<Rfq | undefined> => {
  const { rows } = await pool.query<RfqRow>(
    `${rfqSelect} WHERE r.id = $1 LIMIT 1`,
    [rfqId],
  );
  return rows[0] ? mapRfq(rows[0]) : undefined;
};

export const findRfqByRfqNoOrDocNo = async (
  customerRfqNumber: string,
  docNumber: string,
): Promise<Rfq | undefined> => {
  const rfqNo = customerRfqNumber.trim();
  const docNo = docNumber.trim();
  if (!rfqNo && !docNo) return undefined;

  const { rows } = await pool.query<RfqRow>(
    `
      ${rfqSelect}
      WHERE
        ($1 <> '' AND LOWER(r.customer_rfq_number) = LOWER($1))
        OR ($2 <> '' AND LOWER(r.doc_number) = LOWER($2))
      ORDER BY
        CASE
          WHEN $1 <> '' AND LOWER(r.customer_rfq_number) = LOWER($1) THEN 0
          ELSE 1
        END,
        r.created_at ASC
      LIMIT 1
    `,
    [rfqNo, docNo],
  );
  return rows[0] ? mapRfq(rows[0]) : undefined;
};

export const fillMissingRfqNumbers = async (
  rfqId: number,
  customerRfqNumber: string,
  docNumber: string,
): Promise<void> => {
  const rfqNo = customerRfqNumber.trim();
  const docNo = docNumber.trim();
  if (!rfqNo && !docNo) return;

  await pool.query(
    `
      UPDATE rfqs
      SET
        customer_rfq_number = CASE
          WHEN customer_rfq_number = '' AND $2 <> '' THEN $2
          ELSE customer_rfq_number
        END,
        doc_number = CASE
          WHEN doc_number = '' AND $3 <> '' THEN $3
          ELSE doc_number
        END,
        updated_at = NOW()
      WHERE id = $1
    `,
    [rfqId, customerRfqNumber.trim(), docNumber.trim()],
  );
};

/** Run it inside withTransaction() together with the source snapshot. */
export const insertEmailRfq = async (input: EmailRfqInput): Promise<Rfq> => {
  const { rows } = await pool.query<{ id: string | number }>(
    `
      INSERT INTO rfqs (
        internal_id,
        customer_rfq_number,
        customer_name,
        company_name,
        delivery_address,
        received_date,
        closing_date,
        closing_time,
        delivery_date,
        doc_number,
        buyer_email,
        delivery_location,
        email_subject,
        email_received_at,
        assigned_user_id,
        status,
        source
      )
      VALUES (
        'RFQ-' || nextval('rfq_internal_id'),
        $1, $2, $3, $4,
        $12::timestamptz::date,
        $5, $6, $7, $8, $9, $10, $11,
        $12::timestamptz,
        NULL,
        '${RFQ_ACTIVE_STATUSES.NEW}',
        '${RFQ_SOURCES.EMAIL}'
      )
      RETURNING id
    `,
    [
      input.customerRfqNumber.trim(),
      input.customer.trim(),
      input.companyName.trim(),
      input.deliveryAddress.trim(),
      input.closingDate.trim() || null,
      input.closingTime.trim(),
      input.deliveryDate.trim() || null,
      input.docNumber.trim(),
      input.buyerEmail.trim(),
      input.deliveryLocation.trim(),
      input.emailSubject.trim(),
      input.emailReceivedAt || null,
    ],
  );

  const createdId = Number(rows[0]?.id);
  const created = Number.isInteger(createdId)
    ? await findRfqById(createdId)
    : undefined;
  if (!created) {
    throw new Error("Failed to create RFQ.");
  }
  await recordCreated(created, null);
  await noteRfqActivity(
    created.id,
    RFQ_ACTIVITY_TYPES.RFQ_CREATED,
    created.internalId,
    null,
  );
  return created;
};

export const listRfqs = async (
  query: RfqListQuery,
  currentUserId: number,
): Promise<RfqListResult> => {
  const conditions: string[] = [];
  const values: unknown[] = [];
  let index = 1;

  if (query.view === "unassigned") {
    conditions.push("r.assigned_user_id IS NULL");
  } else if (query.view === "assigned") {
    conditions.push(`r.assigned_user_id = $${index++}`);
    values.push(currentUserId);
  }

  if (query.status) {
    conditions.push(`r.status = $${index++}`);
    values.push(query.status);
  } else {
    // "All statuses" hides closed RFQs; pick the Closed filter to see them.
    conditions.push(`r.status <> '${RFQ_STATUSES.CLOSED}'`);
  }

  if (query.assignedUserId) {
    const assignedUserId = Number(query.assignedUserId);
    if (Number.isInteger(assignedUserId) && assignedUserId > 0) {
      conditions.push(`r.assigned_user_id = $${index++}`);
      values.push(assignedUserId);
    }
  }

  if (query.q) {
    conditions.push(
      `(
        r.internal_id ILIKE $${index}
        OR r.customer_rfq_number ILIKE $${index}
        OR r.doc_number ILIKE $${index}
      )`,
    );
    values.push(`%${query.q}%`);
    index += 1;
  }

  const receivedDateExpr =
    "COALESCE(r.email_received_at::date, r.received_date)";

  if (query.dateFrom) {
    conditions.push(`${receivedDateExpr} >= $${index++}::date`);
    values.push(query.dateFrom);
  }

  if (query.dateTo) {
    conditions.push(`${receivedDateExpr} <= $${index++}::date`);
    values.push(query.dateTo);
  }

  const where =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const pageValue = Number(query.page);
  const pageSizeValue = Number(query.pageSize);
  const page = Number.isInteger(pageValue) && pageValue > 0 ? pageValue : 1;
  const pageSize =
    Number.isInteger(pageSizeValue) && pageSizeValue > 0
      ? pageSizeValue
      : DEFAULT_PAGE_SIZE;
  const offset = (page - 1) * pageSize;

  const countResult = await pool.query<{ total: string | number }>(
    `SELECT COUNT(*)::int AS total FROM rfqs r ${where}`,
    values,
  );
  const total = Number(countResult.rows[0]?.total ?? 0);

  const orderBy =
    query.sort === "activity"
      ? "last_activity_at DESC, r.id DESC"
      : "r.created_at DESC";

  const { rows } = await pool.query<RfqRow>(
    `${rfqSelect} ${where} ORDER BY ${orderBy} LIMIT $${index++} OFFSET $${index}`,
    [...values, pageSize, offset],
  );

  return {
    items: rows.map(mapRfq),
    total,
    page,
    pageSize,
  };
};

export const updateRfqHeader = async (
  rfqId: number,
  input: RfqHeaderInput,
): Promise<Rfq | undefined> => {
  const { rowCount } = await pool.query(
    `
      UPDATE rfqs
      SET
        customer_rfq_number = $2,
        customer_name = $3,
        company_name = $4,
        delivery_address = $5,
        received_date = $6,
        closing_date = $7,
        delivery_date = $8,
        doc_number = $9,
        closing_time = $10,
        buyer_email = $11,
        delivery_location = $12,
        updated_at = NOW()
      WHERE id = $1
    `,
    [
      rfqId,
      input.customerRfqNumber.trim(),
      input.customer.trim(),
      input.companyName.trim(),
      input.deliveryAddress.trim(),
      input.receivedDate.trim() || null,
      input.closingDate.trim() || null,
      input.deliveryDate.trim() || null,
      input.docNumber.trim(),
      input.closingTime.trim(),
      input.buyerEmail.trim(),
      input.deliveryLocation.trim(),
    ],
  );

  if (!rowCount) return undefined;
  await noteRfqActivity(
    rfqId,
    RFQ_ACTIVITY_TYPES.RFQ_HEADER_UPDATED,
    input.docNumber.trim(),
    null,
  );
  return findRfqById(rfqId);
};

export const assignRfq = (
  rfqId: number,
  assignedUserId: number,
  assignedBy: number,
): Promise<Rfq | undefined> => withTransaction(async () => {
  const { rows } = await pool.query<{ status: RfqStatus }>(
    `
      UPDATE rfqs
      SET
        assigned_at = CASE
          WHEN assigned_user_id IS DISTINCT FROM $2 THEN NOW()
          ELSE assigned_at
        END,
        assigned_by = CASE
          WHEN assigned_user_id IS DISTINCT FROM $2 THEN $3
          ELSE assigned_by
        END,
        assigned_user_id = $2,
        updated_at = NOW()
      WHERE id = $1
      RETURNING status
    `,
    [rfqId, assignedUserId, assignedBy],
  );

  const current = rows[0];
  if (!current) return undefined;
  if (
    current.status === RFQ_STATUSES.NEW ||
    current.status === RFQ_STATUSES.UNASSIGNED
  ) {
    await updateRfqStatus(rfqId, RFQ_STATUSES.ASSIGNED, assignedBy);
  }
  await recordAudit({
    actorId: assignedBy,
    action: AUDIT_ACTIONS.RFQ_ASSIGNED,
    entityType: AUDIT_ENTITIES.RFQ,
    entityId: rfqId,
    rfqId,
    data: { assignedUserId },
  });
  await noteRfqActivity(
    rfqId,
    RFQ_ACTIVITY_TYPES.RFQ_ASSIGNED,
    String(assignedUserId),
    assignedBy,
  );
  return findRfqById(rfqId);
});

export const updateRfqSource = async (
  rfqId: number,
  source: RfqSource,
): Promise<void> => {
  await pool.query(
    `UPDATE rfqs SET source = $2, updated_at = NOW() WHERE id = $1`,
    [rfqId, source],
  );
  await noteRfqActivity(rfqId, RFQ_ACTIVITY_TYPES.SOURCE_CHANGED, source, null);
};

const touchRfq = async (rfqId: number): Promise<void> => {
  await pool.query(`UPDATE rfqs SET updated_at = NOW() WHERE id = $1`, [rfqId]);
};

/**
 * The only place that changes an RFQ's status. Finished RFQs stay as they are.
 * Every change leaves a status event and an audit entry.
 */
export const updateRfqStatus = (
  rfqId: number,
  status: RfqStatus,
  actorId: number | null = null,
): Promise<void> =>
  withTransaction(async () => {
    const { rows } = await pool.query<{ status: RfqStatus }>(
      `SELECT status FROM rfqs WHERE id = $1 FOR UPDATE`,
      [rfqId],
    );
    const previous = rows[0]?.status;
    if (
      !previous ||
      previous === status ||
      previous === RFQ_STATUSES.CLOSED ||
      previous === RFQ_STATUSES.COMPLETED
    ) {
      return;
    }
    await pool.query(
      `UPDATE rfqs SET status = $2, updated_at = NOW() WHERE id = $1`,
      [rfqId, status],
    );
    await pool.query(
      `INSERT INTO rfq_status_events (rfq_id, status) VALUES ($1, $2)`,
      [rfqId, status],
    );
    await recordAudit({
      actorId,
      action: AUDIT_ACTIONS.RFQ_STATUS_CHANGED,
      entityType: AUDIT_ENTITIES.RFQ,
      entityId: rfqId,
      rfqId,
      data: { from: previous, to: status },
    });
    await noteRfqActivity(
      rfqId,
      RFQ_ACTIVITY_TYPES.STATUS_CHANGED,
      status,
      actorId,
    );
  });

export const clearRfqAssignee = (
  rfqId: number,
  clearedBy: number,
): Promise<Rfq | undefined> => withTransaction(async () => {
  const { rows } = await pool.query<{ status: RfqStatus }>(
    `
      UPDATE rfqs
      SET
        assigned_user_id = NULL,
        updated_at = NOW()
      WHERE id = $1
        AND status NOT IN (
          '${RFQ_STATUSES.CLOSED}',
          '${RFQ_STATUSES.COMPLETED}'
        )
      RETURNING status
    `,
    [rfqId],
  );

  const current = rows[0];
  if (!current) return undefined;
  if (current.status === RFQ_STATUSES.ASSIGNED) {
    await updateRfqStatus(rfqId, RFQ_STATUSES.UNASSIGNED, clearedBy);
  }
  await recordAudit({
    actorId: clearedBy,
    action: AUDIT_ACTIONS.RFQ_UNASSIGNED,
    entityType: AUDIT_ENTITIES.RFQ,
    entityId: rfqId,
    rfqId,
  });
  await noteRfqActivity(
    rfqId,
    RFQ_ACTIVITY_TYPES.RFQ_UNASSIGNED,
    "",
    clearedBy,
  );
  return findRfqById(rfqId);
});

export const updateRfqProductMatchingStatus = async (
  rfqId: number,
  productMatchingStatus: ProductMatchingJobStatus,
): Promise<void> => {
  await pool.query(
    `
      UPDATE rfqs
      SET product_matching_status = $2, updated_at = NOW()
      WHERE id = $1
    `,
    [rfqId, productMatchingStatus],
  );
  await noteRfqActivity(
    rfqId,
    RFQ_ACTIVITY_TYPES.PRODUCT_MATCHING_STATUS_CHANGED,
    productMatchingStatus,
    null,
  );
};

export const listLineItems = async (rfqId: number): Promise<RfqLineItem[]> => {
  const { rows } = await pool.query<LineItemRow>(
    `${lineItemSelect} WHERE rfq_id = $1 ORDER BY id ASC`,
    [rfqId],
  );
  return withLineMatches(rows.map(mapLineItem));
};

/** Lines that take part in matching, enquiries and totals. */
export const listActiveLineItems = async (
  rfqId: number,
): Promise<RfqLineItem[]> => {
  const { rows } = await pool.query<LineItemRow>(
    `${lineItemSelect} WHERE rfq_id = $1 AND is_active = TRUE ORDER BY id ASC`,
    [rfqId],
  );
  return withLineMatches(rows.map(mapLineItem));
};

/** Mark older lines inactive because newer lines replaced them. */
export const supersedeLineItems = async (
  rfqId: number,
  pairs: { oldLineId: number; newLineId: number }[],
): Promise<number> => {
  let count = 0;
  for (const pair of pairs) {
    const result = await pool.query(
      `
        UPDATE rfq_line_items
        SET
          is_active = FALSE,
          inactive_reason = '${LINE_ITEM_INACTIVE_REASONS.SUPERSEDED}',
          superseded_by = $3,
          deactivated_at = NOW(),
          deactivated_by = NULL,
          updated_at = NOW()
        WHERE rfq_id = $1
          AND is_active = TRUE
          AND (id = $2 OR parent_line_id = $2)
      `,
      [rfqId, pair.oldLineId, pair.newLineId],
    );
    count += result.rowCount ?? 0;
  }
  if (count > 0) await touchRfq(rfqId);
  return count;
};

/** Switch a line (and its split options) active or inactive. */
export const setLineItemActive = async (
  rfqId: number,
  lineItemId: number,
  isActive: boolean,
  reason: LineItemInactiveReason | "",
  userId: number,
): Promise<number> => {
  const result = isActive
    ? await pool.query(
        `
          UPDATE rfq_line_items
          SET
            is_active = TRUE,
            inactive_reason = '',
            superseded_by = NULL,
            deactivated_at = NULL,
            deactivated_by = NULL,
            updated_at = NOW()
          WHERE rfq_id = $1
            AND is_active = FALSE
            AND (id = $2 OR parent_line_id = $2)
        `,
        [rfqId, lineItemId],
      )
    : await pool.query(
        `
          UPDATE rfq_line_items
          SET
            is_active = FALSE,
            inactive_reason = $3,
            deactivated_at = NOW(),
            deactivated_by = $4,
            updated_at = NOW()
          WHERE rfq_id = $1
            AND is_active = TRUE
            AND (id = $2 OR parent_line_id = $2)
        `,
        [rfqId, lineItemId, reason, userId],
      );
  const changed = result.rowCount ?? 0;
  if (changed > 0) await touchRfq(rfqId);
  return changed;
};

export const insertLineItem = async (
  rfqId: number,
  input: RfqLineItemInput,
  isDraft = false,
  sourceDocumentId: number | null = null,
  parentLineId: number | null = null,
): Promise<RfqLineItem> => {
  const mapped = withManufacturerOptions(input);
  const { rows } = await pool.query<LineItemRow>(
    `
      INSERT INTO rfq_line_items (
        rfq_id,
        customer_item_number,
        description,
        product_name,
        manufacturer,
        manufacturers,
        part_number,
        quantity,
        unit_of_measure,
        currency,
        technical_specification,
        status,
        is_draft,
        source_document_id,
        parent_line_id,
        extra_fields
      )
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, '${LINE_ITEM_ACTIVE_STATUSES.NEW}', $12, $13, $14, $15::jsonb)
      RETURNING *
    `,
    [
      rfqId,
      mapped.customerItemNumber.trim(),
      mapped.description.trim(),
      (mapped.productName ?? "").trim(),
      mapped.manufacturer,
      JSON.stringify(mapped.manufacturers),
      mapped.partNumber,
      mapped.quantity.trim(),
      mapped.unitOfMeasure.trim(),
      mapped.currency.trim(),
      mapped.technicalSpecification.trim(),
      isDraft,
      sourceDocumentId,
      parentLineId,
      JSON.stringify(mapped.extraFields ?? {}),
    ],
  );

  const created = rows[0];
  if (!created) {
    throw new Error("Failed to create line item.");
  }
  await noteRfqActivity(
    rfqId,
    RFQ_ACTIVITY_TYPES.LINE_ITEM_ADDED,
    created.customer_item_number,
    null,
  );
  return mapLineItem(created);
};

export const updateLineItem = async (
  rfqId: number,
  lineItemId: number,
  input: RfqLineItemInput,
): Promise<RfqLineItem | undefined> => {
  const mapped = withManufacturerOptions(input);
  const { rows } = await pool.query<LineItemRow>(
    `
      UPDATE rfq_line_items
      SET
        customer_item_number = $3,
        description = $4,
        product_name = $5,
        manufacturer = $6,
        manufacturers = $7::jsonb,
        part_number = $8,
        quantity = $9,
        unit_of_measure = $10,
        currency = $11,
        technical_specification = $12,
        extra_fields = COALESCE($13::jsonb, extra_fields),
        updated_at = NOW()
      WHERE id = $2 AND rfq_id = $1
      RETURNING *
    `,
    [
      rfqId,
      lineItemId,
      mapped.customerItemNumber.trim(),
      mapped.description.trim(),
      (mapped.productName ?? "").trim(),
      mapped.manufacturer,
      JSON.stringify(mapped.manufacturers),
      mapped.partNumber,
      mapped.quantity.trim(),
      mapped.unitOfMeasure.trim(),
      mapped.currency.trim(),
      mapped.technicalSpecification.trim(),
      // Callers that do not send extraFields keep what is stored.
      mapped.extraFields ? JSON.stringify(mapped.extraFields) : null,
    ],
  );

  const updated = rows[0];
  if (!updated) return undefined;
  await noteRfqActivity(
    rfqId,
    RFQ_ACTIVITY_TYPES.LINE_ITEM_UPDATED,
    updated.customer_item_number,
    null,
  );
  return mapLineItem(updated);
};

export const deleteLineItem = async (
  rfqId: number,
  lineItemId: number,
): Promise<boolean> => {
  const result = await pool.query(
    `DELETE FROM rfq_line_items WHERE id = $2 AND rfq_id = $1`,
    [rfqId, lineItemId],
  );
  const deleted = (result.rowCount ?? 0) > 0;
  if (deleted) {
    await noteRfqActivity(
      rfqId,
      RFQ_ACTIVITY_TYPES.LINE_ITEM_DELETED,
      String(lineItemId),
      null,
    );
    await touchRfq(rfqId);
  }
  return deleted;
};

export const deleteRfq = async (rfqId: number): Promise<boolean> => {
  // The RFQ's activity log goes with it, so nothing can be logged afterwards.
  const result = await pool.query(`DELETE FROM rfqs WHERE id = $1`, [rfqId]);
  return (result.rowCount ?? 0) > 0;
};

export const loadRfqDetail = async (
  rfqId: number,
): Promise<RfqDetail | undefined> => {
  const rfq = await findRfqById(rfqId);
  if (!rfq) return undefined;

  const lineItems = await listLineItems(rfqId);
  const documents = await listRfqDocuments(rfqId);
  const enquiries = await listEnquiriesForRfq(rfqId);
  const statusHistory = await listRfqStatusEvents(rfqId);
  const activityLog = await listRfqActivity(rfqId);
  const qty = await pool.query<{ total: string }>(
    `
      SELECT COALESCE(SUM(NULLIF(regexp_replace(quantity, '[^0-9.-]', '', 'g'), '')::numeric), 0)::text AS total
      FROM rfq_line_items
      WHERE rfq_id = $1 AND is_draft = FALSE AND is_active = TRUE
    `,
    [rfqId],
  );
  const totalQuantity = Number(qty.rows[0]?.total ?? 0);
  return {
    ...rfq,
    lineItems,
    documents,
    enquiries,
    statusHistory,
    activityLog,
    totalQuantity,
  };
};

const listRfqStatusEvents = async (
  rfqId: number,
): Promise<RfqStatusEvent[]> => {
  const { rows } = await pool.query<{
    status: RfqStatus;
    changed_at: Date | string;
  }>(
    `
      SELECT status, changed_at
      FROM rfq_status_events
      WHERE rfq_id = $1
      ORDER BY changed_at ASC, id ASC
    `,
    [rfqId],
  );
  return rows.map((row) => ({
    status: row.status,
    changedAt: toIsoDateTime(row.changed_at) ?? "",
  }));
};

type DocumentRow = {
  id: string | number;
  rfq_id: string | number;
  file_name: string;
  stored_name: string;
  mime_type: string;
  document_type: string;
  uploaded_at: Date | string;
  uploaded_by_name: string | null;
  is_draft: boolean;
  extraction_status: DocumentExtractionStatus;
  extraction_progress: string | number;
  extracted_line_count: string | number;
  active_line_count: string | number;
  file_hash: string;
  group_id: string | null;
  group_name: string;
  version: number;
  source_snapshot_id: number | null;
  extraction_error: string;
  extraction_warnings: string[];
  expected_line_count: number | null;
};

const documentSelect = `
  SELECT
    d.id,
    d.rfq_id,
    d.file_name,
    d.stored_name,
    d.mime_type,
    d.document_type,
    d.uploaded_at,
    u.name AS uploaded_by_name,
    d.is_draft,
    d.extraction_status,
    d.extraction_progress,
    d.group_id,
    d.group_name,
    d.file_hash,
    d.version,
    d.source_snapshot_id,
    d.extraction_error,
    d.extraction_warnings,
    d.expected_line_count,
    (
      SELECT COUNT(*)::int
      FROM rfq_line_items li
      WHERE li.source_document_id = d.id
    ) AS extracted_line_count,
    (
      SELECT COUNT(*)::int
      FROM rfq_line_items li
      WHERE li.source_document_id = d.id AND li.is_active = TRUE
    ) AS active_line_count
  FROM rfq_documents d
  LEFT JOIN auth_users u ON u.id = d.uploaded_by
`;

const mapDocument = (row: DocumentRow): RfqDocument => ({
  id: Number(row.id),
  rfqId: Number(row.rfq_id),
  fileName: row.file_name,
  storedName: row.stored_name,
  mimeType: row.mime_type ?? "",
  documentType: row.document_type ?? "",
  uploadedAt: toIsoDateTime(row.uploaded_at) ?? "",
  uploadedByName: row.uploaded_by_name ?? "",
  isDraft: Boolean(row.is_draft),
  extractionStatus:
    row.extraction_status ?? DOCUMENT_EXTRACTION_STATUSES.COMPLETED,
  extractionProgress: Number(row.extraction_progress ?? 0),
  extractedLineCount: Number(row.extracted_line_count ?? 0),
  activeLineCount: Number(row.active_line_count ?? 0),
  fileHash: row.file_hash ?? "",
  groupId: row.group_id ?? null,
  groupName: row.group_name ?? "",
  version: row.version,
  sourceSnapshotId: row.source_snapshot_id,
  extractionError: row.extraction_error,
  extractionWarnings: row.extraction_warnings,
  expectedLineCount: row.expected_line_count,
});

export const listRfqDocuments = async (
  rfqId: number,
): Promise<RfqDocument[]> => {
  const { rows } = await pool.query<DocumentRow>(
    `${documentSelect} WHERE d.rfq_id = $1 ORDER BY d.uploaded_at DESC`,
    [rfqId],
  );
  return rows.map(mapDocument);
};

export const findRfqDocument = async (
  rfqId: number,
  documentId: number,
): Promise<RfqDocument | undefined> => {
  const { rows } = await pool.query<DocumentRow>(
    `${documentSelect} WHERE d.rfq_id = $1 AND d.id = $2`,
    [rfqId, documentId],
  );
  const row = rows[0];
  return row ? mapDocument(row) : undefined;
};

export const insertRfqDocument = async (input: {
  rfqId: number;
  fileName: string;
  storedName: string;
  mimeType: string;
  documentType: string;
  /** Null for files that arrived by email. */
  uploadedBy: number | null;
  sourceSnapshotId?: number | null;
  isDraft?: boolean;
  extractionStatus?: DocumentExtractionStatus;
  groupId?: string;
  groupName?: string;
  fileHash?: string;
}): Promise<RfqDocument> => {
  const { rows } = await pool.query<{ id: string | number }>(
    `
      INSERT INTO rfq_documents (
        rfq_id,
        file_name,
        stored_name,
        mime_type,
        document_type,
        uploaded_by,
        is_draft,
        extraction_status,
        group_id,
        group_name,
        file_hash,
        source_snapshot_id,
        version
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
        (
          SELECT COALESCE(MAX(version), 0) + 1
          FROM rfq_documents
          WHERE rfq_id = $1 AND LOWER(file_name) = LOWER($2)
        )
      )
      RETURNING id
    `,
    [
      input.rfqId,
      input.fileName,
      input.storedName,
      input.mimeType,
      input.documentType,
      input.uploadedBy,
      Boolean(input.isDraft),
      input.extractionStatus ?? DOCUMENT_EXTRACTION_STATUSES.COMPLETED,
      input.groupId ?? null,
      input.groupName ?? "",
      input.fileHash ?? "",
      input.sourceSnapshotId ?? null,
    ],
  );
  const created = await findRfqDocument(input.rfqId, Number(rows[0]?.id));
  if (!created) {
    throw new Error("Document insert did not return a row.");
  }
  await noteRfqActivity(
    input.rfqId,
    RFQ_ACTIVITY_TYPES.DOCUMENT_UPLOADED,
    created.fileName,
    input.uploadedBy,
  );
  return created;
};

export const listDocumentsByGroup = async (
  groupId: string,
): Promise<RfqDocument[]> => {
  const { rows } = await pool.query<DocumentRow>(
    `${documentSelect} WHERE d.group_id = $1 ORDER BY d.uploaded_at ASC`,
    [groupId],
  );
  return rows.map(mapDocument);
};

export const deleteDocumentGroup = async (
  rfqId: number,
  groupId: string,
): Promise<{ deletedDocCount: number; deletedLineCount: number }> => {
  const { rows: lineRows } = await pool.query<{ cnt: string }>(
    `
      SELECT COUNT(*)::text AS cnt
      FROM rfq_line_items li
      JOIN rfq_documents d ON d.id = li.source_document_id
      WHERE d.rfq_id = $1 AND d.group_id = $2
    `,
    [rfqId, groupId],
  );
  const { rowCount } = await pool.query(
    `DELETE FROM rfq_documents WHERE rfq_id = $1 AND group_id = $2`,
    [rfqId, groupId],
  );
  const deletedLineCount = Number(lineRows[0]?.cnt ?? 0);
  await noteRfqActivity(
    rfqId,
    RFQ_ACTIVITY_TYPES.DOCUMENT_GROUP_DELETED,
    groupId,
    null,
  );
  return { deletedDocCount: rowCount ?? 0, deletedLineCount };
};

export const updateDocumentExtractionStatus = async (
  rfqId: number,
  documentId: number,
  status: DocumentExtractionStatus,
): Promise<RfqDocument | undefined> => {
  await pool.query(
    `
      UPDATE rfq_documents
      SET
        extraction_status = $3,
        extraction_progress = CASE
          WHEN $3 = '${DOCUMENT_EXTRACTION_STATUSES.COMPLETED}' THEN 100
          WHEN $3 = '${DOCUMENT_EXTRACTION_STATUSES.RUNNING}' THEN 0
          ELSE extraction_progress
        END
      WHERE rfq_id = $1 AND id = $2
    `,
    [rfqId, documentId, status],
  );
  await noteRfqActivity(
    rfqId,
    RFQ_ACTIVITY_TYPES.DOCUMENT_EXTRACTION_STATUS,
    status,
    null,
  );
  return findRfqDocument(rfqId, documentId);
};

/** An earlier upload of the same file on this RFQ, if any. */
export const findDocumentByHash = async (
  rfqId: number,
  fileHash: string,
  excludeDocumentId: number,
): Promise<RfqDocument | undefined> => {
  if (!fileHash) return undefined;
  const { rows } = await pool.query<DocumentRow>(
    `${documentSelect}
      WHERE d.rfq_id = $1 AND d.file_hash = $2 AND d.id <> $3
      ORDER BY d.uploaded_at ASC
      LIMIT 1`,
    [rfqId, fileHash, excludeDocumentId],
  );
  const row = rows[0];
  return row ? mapDocument(row) : undefined;
};

/** Merge newly extracted RFQ-level values over the stored ones. */
export const mergeRfqHeaderFields = async (
  rfqId: number,
  fields: Record<string, ExtraFieldValue>,
): Promise<void> => {
  await pool.query(
    `
      UPDATE rfqs
      SET header_fields = header_fields || $2::jsonb, updated_at = NOW()
      WHERE id = $1
    `,
    [rfqId, JSON.stringify(fields)],
  );
};

/** Fill one empty header column; never overwrites what a user typed. */
export type FillableRfqColumn =
  | "customer_rfq_number"
  | "customer_name"
  | "closing_date"
  | "closing_time"
  | "buyer_email"
  | "delivery_location";

export const fillEmptyRfqColumn = async (
  rfqId: number,
  column: FillableRfqColumn,
  value: string,
): Promise<boolean> => {
  const emptyCheck =
    column === "closing_date" ? `${column} IS NULL` : `${column} = ''`;
  const cast = column === "closing_date" ? "$2::date" : "$2";
  const result = await pool.query(
    `UPDATE rfqs SET ${column} = ${cast}, updated_at = NOW() WHERE id = $1 AND ${emptyCheck}`,
    [rfqId, value],
  );
  return (result.rowCount ?? 0) > 0;
};

/** Save the RFQ's template and a frozen copy of its fields. */
export const setRfqTemplate = async (
  rfqId: number,
  templateId: number,
  fields: TemplateField[],
): Promise<void> => {
  await pool.query(
    `
      UPDATE rfqs
      SET template_id = $2, template_snapshot = $3::jsonb, updated_at = NOW()
      WHERE id = $1
    `,
    [rfqId, templateId, JSON.stringify(fields)],
  );
};

/** Allow a group to be merged again after re-extraction. */
export const resetGroupMerge = async (groupId: string): Promise<void> => {
  await pool.query(
    `UPDATE rfq_documents SET group_merged = FALSE WHERE group_id = $1`,
    [groupId],
  );
};

/** True only for the one caller that gets to merge this group. */
export const claimGroupMerge = async (groupId: string): Promise<boolean> => {
  const result = await pool.query(
    `
      UPDATE rfq_documents
      SET group_merged = TRUE
      WHERE group_id = $1 AND group_merged = FALSE
    `,
    [groupId],
  );
  return (result.rowCount ?? 0) > 0;
};

export const failInterruptedExtractions = async () => {
  const result = await pool.query(
    `
      UPDATE rfq_documents
      SET extraction_status = '${DOCUMENT_EXTRACTION_STATUSES.FAILED}'
      WHERE extraction_status IN (
        '${DOCUMENT_EXTRACTION_STATUSES.RUNNING}',
        '${DOCUMENT_EXTRACTION_STATUSES.PENDING}'
      )
    `,
  );
  return result.rowCount ?? 0;
};

/** Documents left RUNNING/PENDING by a server restart. */
export const listInterruptedExtractions = async (): Promise<RfqDocument[]> => {
  const { rows } = await pool.query<DocumentRow>(
    `${documentSelect}
      WHERE d.extraction_status IN (
        '${DOCUMENT_EXTRACTION_STATUSES.RUNNING}',
        '${DOCUMENT_EXTRACTION_STATUSES.PENDING}'
      )
      ORDER BY d.id ASC`,
  );
  return rows.map(mapDocument);
};

/** Moves a line to another document of the same group. */
export const setLineItemDocument = async (
  lineItemId: number,
  documentId: number,
): Promise<void> => {
  await pool.query(
    `UPDATE rfq_line_items SET source_document_id = $2, updated_at = NOW() WHERE id = $1`,
    [lineItemId, documentId],
  );
};

/** Drop lines a crashed run left behind so a rerun starts clean. */
export const deleteDocumentLineItems = async (
  rfqId: number,
  documentId: number,
): Promise<number> => {
  const result = await pool.query(
    `DELETE FROM rfq_line_items WHERE rfq_id = $1 AND source_document_id = $2`,
    [rfqId, documentId],
  );
  return result.rowCount ?? 0;
};

/** Keep a document that could not be read, so the user can see why and retry. */
export const failDocumentExtraction = async (
  rfqId: number,
  documentId: number,
  error: string,
): Promise<void> => {
  await pool.query(
    `
      UPDATE rfq_documents
      SET extraction_status = '${DOCUMENT_EXTRACTION_STATUSES.FAILED}',
        extraction_error = $3
      WHERE rfq_id = $1 AND id = $2
    `,
    [rfqId, documentId, error],
  );
};

export const saveExtractionReport = async (
  rfqId: number,
  documentId: number,
  report: { expectedLineCount: number | null; warnings: string[] },
): Promise<void> => {
  await pool.query(
    `
      UPDATE rfq_documents
      SET expected_line_count = $3, extraction_warnings = $4::jsonb
      WHERE rfq_id = $1 AND id = $2
    `,
    [
      rfqId,
      documentId,
      report.expectedLineCount,
      JSON.stringify(report.warnings),
    ],
  );
};

export const resetDocumentForRerun = async (
  rfqId: number,
  documentId: number,
): Promise<void> => {
  await pool.query(
    `
      UPDATE rfq_documents
      SET extraction_status = '${DOCUMENT_EXTRACTION_STATUSES.RUNNING}',
        extraction_progress = 0,
        extraction_error = '',
        extraction_warnings = '[]'::jsonb,
        expected_line_count = NULL
      WHERE rfq_id = $1 AND id = $2
    `,
    [rfqId, documentId],
  );
};

export const updateDocumentExtractionProgress = async (
  rfqId: number,
  documentId: number,
  percent: number,
  usage?: ExtractionTokenUsage,
  fileName?: string,
) => {
  const progress = Math.max(0, Math.min(100, Math.round(percent)));
  await pool.query(
    `
      UPDATE rfq_documents
      SET extraction_progress = GREATEST(extraction_progress, $3)
      WHERE rfq_id = $1
        AND id = $2
        AND extraction_status = '${DOCUMENT_EXTRACTION_STATUSES.RUNNING}'
    `,
    [rfqId, documentId, progress],
  );
  if (progress >= 100) {
    await noteRfqActivity(
      rfqId,
      RFQ_ACTIVITY_TYPES.DOCUMENT_EXTRACTION_COMPLETED,
      fileName?.trim() || String(documentId),
      null,
      usage,
      { documentId },
    );
  }
};

export const deleteRfqDocument = async (
  rfqId: number,
  documentId: number,
): Promise<{ document: RfqDocument; deletedLineCount: number } | undefined> => {
  const document = await findRfqDocument(rfqId, documentId);
  if (!document) return undefined;
  await pool.query(`DELETE FROM rfq_documents WHERE rfq_id = $1 AND id = $2`, [
    rfqId,
    documentId,
  ]);
  if (!document.isDraft) await touchRfq(rfqId);
  return { document, deletedLineCount: document.extractedLineCount };
};

export const commitRfqDrafts = async (rfqId: number): Promise<void> => {
  await pool.query(
    `
      UPDATE rfq_line_items
      SET is_draft = FALSE, updated_at = NOW()
      WHERE rfq_id = $1 AND is_draft = TRUE
    `,
    [rfqId],
  );
  await pool.query(
    `
      UPDATE rfq_documents
      SET is_draft = FALSE
      WHERE rfq_id = $1 AND is_draft = TRUE
    `,
    [rfqId],
  );
  await noteRfqActivity(rfqId, RFQ_ACTIVITY_TYPES.DRAFTS_COMMITTED, "", null);
};

export const deleteExpiredDraftLineItems = async (
  olderThanHours: number,
): Promise<number> => {
  const result = await pool.query(
    `
      DELETE FROM rfq_line_items
      WHERE is_draft = TRUE
        AND created_at < NOW() - ($1 * INTERVAL '1 hour')
    `,
    [olderThanHours],
  );
  return result.rowCount ?? 0;
};

export const deleteExpiredDraftDocuments = async (
  olderThanHours: number,
): Promise<RfqDocument[]> => {
  const { rows } = await pool.query<DocumentRow>(
    `
      DELETE FROM rfq_documents
      WHERE is_draft = TRUE
        AND uploaded_at < NOW() - ($1 * INTERVAL '1 hour')
      RETURNING
        id,
        rfq_id,
        file_name,
        stored_name,
        mime_type,
        document_type,
        uploaded_at,
        NULL::text AS uploaded_by_name,
        is_draft,
        extraction_status,
        0 AS extraction_progress,
        0 AS extracted_line_count,
        version,
        source_snapshot_id,
        extraction_error,
        extraction_warnings,
        expected_line_count
    `,
    [olderThanHours],
  );
  return rows.map(mapDocument);
};
