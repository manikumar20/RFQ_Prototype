import { getPool } from "../../db/_shared/index.js";
import { MASTER_STATUSES } from "../../types/masters.js";
import { listRepliesForRfq } from "../mail/mailDb.js";
import {
  ENQUIRY_STATUSES,
  SUPPLIER_MATCH_METHODS,
  SUPPLIER_MATCH_STATUSES,
} from "../../services/rfq/rfqConstants.js";
import type {
  EnquiryStatus,
  LineSupplierMatch,
  SupplierEnquiry,
  SupplierEnquiryItem,
  SupplierMatchMethod,
  SupplierMatchStatus,
} from "../../types/rfq.js";

const pool = getPool();

type MatchRow = {
  rfq_line_item_id: string | number;
  supplier_id: string | number;
  supplier_name: string;
  match_method: SupplierMatchMethod;
  match_status: SupplierMatchStatus;
};

type SupplierHit = {
  supplier_id: string | number;
  supplier_name: string;
};

type EnquiryRow = {
  id: string | number;
  rfq_id: string | number;
  supplier_id: string | number;
  supplier_name: string;
  status: EnquiryStatus;
  to_email: string | null;
  sent_at: Date | string | null;
  line_item_id: string | number | null;
  product_id: string | number | null;
  product_name: string | null;
  customer_item_number: string | null;
  quantity: string | null;
  unit_of_measure: string | null;
};

const mapMatch = (row: MatchRow): LineSupplierMatch => ({
  supplierId: Number(row.supplier_id),
  supplierName: row.supplier_name ?? "",
  matchMethod: row.match_method ?? SUPPLIER_MATCH_METHODS.PRODUCT,
  matchStatus: row.match_status ?? SUPPLIER_MATCH_STATUSES.SUGGESTED,
});

const mapHit = (row: SupplierHit) => ({
  supplierId: Number(row.supplier_id),
  supplierName: row.supplier_name ?? "",
});

export const listSupplierMatchesForLines = async (
  lineItemIds: number[],
): Promise<Map<number, LineSupplierMatch[]>> => {
  const grouped = new Map<number, LineSupplierMatch[]>();
  if (!lineItemIds.length) return grouped;

  const { rows } = await pool.query<MatchRow>(
    `
      SELECT
        matches.rfq_line_item_id,
        matches.supplier_id,
        suppliers.name AS supplier_name,
        matches.match_method,
        matches.match_status
      FROM rfq_line_item_supplier_matches matches
      INNER JOIN suppliers ON suppliers.id = matches.supplier_id
      WHERE matches.rfq_line_item_id = ANY($1::int[])
      ORDER BY LOWER(suppliers.name)
    `,
    [lineItemIds],
  );

  rows.forEach((row) => {
    const lineId = Number(row.rfq_line_item_id);
    const current = grouped.get(lineId) ?? [];
    current.push(mapMatch(row));
    grouped.set(lineId, current);
  });
  return grouped;
};

export const upsertSupplierMatch = async (
  lineItemId: number,
  match: LineSupplierMatch,
): Promise<LineSupplierMatch> => {
  const { rows } = await pool.query<MatchRow>(
    `
      INSERT INTO rfq_line_item_supplier_matches (
        rfq_line_item_id,
        supplier_id,
        match_method,
        match_status
      )
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (rfq_line_item_id, supplier_id)
      DO UPDATE SET
        match_method = CASE
          WHEN rfq_line_item_supplier_matches.match_method = '${SUPPLIER_MATCH_METHODS.MANUAL}'
            THEN rfq_line_item_supplier_matches.match_method
          ELSE EXCLUDED.match_method
        END,
        -- A user's tick or untick always wins over re-matching.
        match_status = CASE
          WHEN rfq_line_item_supplier_matches.match_status IN (
            '${SUPPLIER_MATCH_STATUSES.SELECTED}',
            '${SUPPLIER_MATCH_STATUSES.UNSELECTED}'
          )
            THEN rfq_line_item_supplier_matches.match_status
          ELSE EXCLUDED.match_status
        END,
        updated_at = NOW()
      RETURNING
        rfq_line_item_id,
        supplier_id,
        $5::text AS supplier_name,
        match_method,
        match_status
    `,
    [
      lineItemId,
      match.supplierId,
      match.matchMethod,
      match.matchStatus,
      match.supplierName,
    ],
  );
  const saved = rows[0];
  if (!saved) throw new Error("Failed to save supplier match.");
  return mapMatch(saved);
};

export const setSupplierMatchStatus = async (
  lineItemId: number,
  supplierId: number,
  matchStatus: SupplierMatchStatus,
): Promise<LineSupplierMatch | undefined> => {
  const { rows } = await pool.query<MatchRow>(
    `
      UPDATE rfq_line_item_supplier_matches matches
      SET match_status = $3, updated_at = NOW()
      FROM suppliers
      WHERE matches.rfq_line_item_id = $1
        AND matches.supplier_id = $2
        AND suppliers.id = matches.supplier_id
      RETURNING
        matches.rfq_line_item_id,
        matches.supplier_id,
        suppliers.name AS supplier_name,
        matches.match_method,
        matches.match_status
    `,
    [lineItemId, supplierId, matchStatus],
  );
  return rows[0] ? mapMatch(rows[0]) : undefined;
};

export const deleteSupplierMatch = async (
  lineItemId: number,
  supplierId: number,
): Promise<void> => {
  await pool.query(
    `
      DELETE FROM rfq_line_item_supplier_matches
      WHERE rfq_line_item_id = $1
        AND supplier_id = $2
    `,
    [lineItemId, supplierId],
  );
};

export const deleteUnselectedSupplierMatches = async (
  lineItemId: number,
  keepSupplierIds: number[],
): Promise<void> => {
  await pool.query(
    `
      DELETE FROM rfq_line_item_supplier_matches
      WHERE rfq_line_item_id = $1
        AND match_status = '${SUPPLIER_MATCH_STATUSES.SUGGESTED}'
    `,
    [lineItemId],
  );
  // Unticked suppliers stay on the line; only automatic picks are replaced.
  if (!keepSupplierIds.length) {
    await pool.query(
      `
        DELETE FROM rfq_line_item_supplier_matches
        WHERE rfq_line_item_id = $1
          AND match_method <> '${SUPPLIER_MATCH_METHODS.MANUAL}'
          AND match_status <> '${SUPPLIER_MATCH_STATUSES.UNSELECTED}'
      `,
      [lineItemId],
    );
    return;
  }
  await pool.query(
    `
      DELETE FROM rfq_line_item_supplier_matches
      WHERE rfq_line_item_id = $1
        AND match_method <> '${SUPPLIER_MATCH_METHODS.MANUAL}'
        AND match_status <> '${SUPPLIER_MATCH_STATUSES.UNSELECTED}'
        AND NOT (supplier_id = ANY($2::int[]))
    `,
    [lineItemId, keepSupplierIds],
  );
};

export const findManufacturerIdByName = async (
  name: string,
): Promise<number | null> => {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const { rows } = await pool.query<{ id: string | number }>(
    `
      SELECT id
      FROM manufacturers
      WHERE LOWER(name) = LOWER($1)
      LIMIT 1
    `,
    [trimmed],
  );
  const id = rows[0]?.id;
  return id === null || id === undefined ? null : Number(id);
};

export const listSuppliersForProduct = async (productId: number) => {
  const { rows } = await pool.query<SupplierHit>(
    `
      SELECT s.id AS supplier_id, s.name AS supplier_name
      FROM product_suppliers ps
      INNER JOIN suppliers s ON s.id = ps.supplier_id
      WHERE ps.product_id = $1
        AND s.status = '${MASTER_STATUSES.ACTIVE}'
      ORDER BY LOWER(s.name)
    `,
    [productId],
  );
  return rows.map(mapHit);
};

export const listLastTimeSuppliersForProduct = async (productId: number) => {
  const { rows } = await pool.query<SupplierHit>(
    `
      SELECT DISTINCT s.id AS supplier_id, s.name AS supplier_name
      FROM rfq_supplier_enquiry_items items
      INNER JOIN rfq_supplier_enquiries enquiries
        ON enquiries.id = items.enquiry_id
      INNER JOIN suppliers s ON s.id = enquiries.supplier_id
      WHERE items.product_id = $1
        AND enquiries.status = '${ENQUIRY_STATUSES.SENT}'
        AND s.status = '${MASTER_STATUSES.ACTIVE}'
      ORDER BY s.name
    `,
    [productId],
  );
  return rows.map(mapHit);
};

export const listSuppliersForMakerPart = async (
  manufacturerId: number,
  partNumber: string,
) => {
  const part = partNumber.trim();
  if (!part) return [];
  const { rows } = await pool.query<SupplierHit>(
    `
      SELECT DISTINCT s.id AS supplier_id, s.name AS supplier_name
      FROM product_manufacturers pm
      INNER JOIN product_suppliers ps ON ps.product_id = pm.product_id
      INNER JOIN suppliers s ON s.id = ps.supplier_id
      WHERE pm.manufacturer_id = $1
        AND LOWER(pm.part_number) = LOWER($2)
        AND s.status = '${MASTER_STATUSES.ACTIVE}'
      ORDER BY s.name
    `,
    [manufacturerId, part],
  );
  return rows.map(mapHit);
};

export const listSuppliersForDescription = async (
  description: string,
  manufacturerId: number | null,
) => {
  const text = description.trim();
  if (!text) return [];
  const { rows } = await pool.query<SupplierHit>(
    `
      SELECT DISTINCT s.id AS supplier_id, s.name AS supplier_name
      FROM products p
      INNER JOIN product_suppliers ps ON ps.product_id = p.id
      INNER JOIN suppliers s ON s.id = ps.supplier_id
      WHERE p.status = '${MASTER_STATUSES.ACTIVE}'
        AND s.status = '${MASTER_STATUSES.ACTIVE}'
        AND (
          p.part_description ILIKE $1
          OR p.technical_specification ILIKE $1
        )
        AND (
          $2::int IS NULL
          OR EXISTS (
            SELECT 1
            FROM product_manufacturers pm
            WHERE pm.product_id = p.id
              AND pm.manufacturer_id = $2
          )
        )
      ORDER BY s.name
      LIMIT 20
    `,
    [`%${text}%`, manufacturerId],
  );
  return rows.map(mapHit);
};

export const listEnquiriesForRfq = async (
  rfqId: number,
): Promise<SupplierEnquiry[]> => {
  const { rows } = await pool.query<EnquiryRow>(
    `
      SELECT
        e.id,
        e.rfq_id,
        e.supplier_id,
        s.name AS supplier_name,
        e.status,
        e.to_email,
        e.sent_at,
        i.line_item_id,
        i.product_id,
        COALESCE(p.part_description, '') AS product_name,
        li.customer_item_number,
        i.quantity,
        i.unit_of_measure
      FROM rfq_supplier_enquiries e
      INNER JOIN suppliers s ON s.id = e.supplier_id
      LEFT JOIN rfq_supplier_enquiry_items i ON i.enquiry_id = e.id
      LEFT JOIN rfq_line_items li ON li.id = i.line_item_id
      LEFT JOIN products p ON p.id = i.product_id
      WHERE e.rfq_id = $1
      ORDER BY LOWER(s.name), i.line_item_id
    `,
    [rfqId],
  );

  const byId = new Map<number, SupplierEnquiry>();
  rows.forEach((row) => {
    const id = Number(row.id);
    const current = byId.get(id) ?? {
      id,
      rfqId: Number(row.rfq_id),
      supplierId: Number(row.supplier_id),
      supplierName: row.supplier_name,
      status: row.status,
      toEmail: row.to_email ?? "",
      sentAt:
        row.sent_at instanceof Date
          ? row.sent_at.toISOString()
          : row.sent_at
            ? String(row.sent_at)
            : null,
      items: [] as SupplierEnquiryItem[],
      replies: [],
    };
    if (row.line_item_id !== null && row.line_item_id !== undefined) {
      current.items.push({
        lineItemId: Number(row.line_item_id),
        customerItemNumber: row.customer_item_number ?? "",
        productId:
          row.product_id === null || row.product_id === undefined
            ? null
            : Number(row.product_id),
        productName: row.product_name ?? "",
        quantity: row.quantity ?? "",
        unitOfMeasure: row.unit_of_measure ?? "",
      });
    }
    byId.set(id, current);
  });
  const replies = await listRepliesForRfq(rfqId);
  replies.forEach((items, enquiryId) => {
    const enquiry = byId.get(enquiryId);
    if (enquiry) enquiry.replies = items;
  });
  return [...byId.values()];
};

export const replaceDraftEnquiries = async (
  rfqId: number,
  packs: {
    supplierId: number;
    items: {
      lineItemId: number;
      productId: number | null;
      quantity: string;
      unitOfMeasure: string;
    }[];
  }[],
): Promise<SupplierEnquiry[]> => {
  await pool.query(
    `
      DELETE FROM rfq_supplier_enquiries
      WHERE rfq_id = $1
        AND status = '${ENQUIRY_STATUSES.DRAFT}'
    `,
    [rfqId],
  );

  for (const pack of packs) {
    const { rows } = await pool.query<{ id: string | number }>(
      `
        INSERT INTO rfq_supplier_enquiries (rfq_id, supplier_id, status)
        VALUES ($1, $2, '${ENQUIRY_STATUSES.DRAFT}')
        ON CONFLICT (rfq_id, supplier_id) DO NOTHING
        RETURNING id
      `,
      [rfqId, pack.supplierId],
    );
    const enquiryId = Number(rows[0]?.id);
    if (!Number.isInteger(enquiryId)) continue;

    await pool.query(
      `DELETE FROM rfq_supplier_enquiry_items WHERE enquiry_id = $1`,
      [enquiryId],
    );

    for (const item of pack.items) {
      await pool.query(
        `
          INSERT INTO rfq_supplier_enquiry_items (
            enquiry_id,
            line_item_id,
            product_id,
            quantity,
            unit_of_measure
          )
          VALUES ($1, $2, $3, $4, $5)
        `,
        [
          enquiryId,
          item.lineItemId,
          item.productId,
          item.quantity,
          item.unitOfMeasure,
        ],
      );
    }
  }

  return listEnquiriesForRfq(rfqId);
};

export const markDraftEnquiriesSent = async (
  rfqId: number,
): Promise<number> => {
  const result = await pool.query(
    `
      UPDATE rfq_supplier_enquiries
      SET status = '${ENQUIRY_STATUSES.SENT}', updated_at = NOW()
      WHERE rfq_id = $1
        AND status = '${ENQUIRY_STATUSES.DRAFT}'
    `,
    [rfqId],
  );
  return result.rowCount ?? 0;
};
