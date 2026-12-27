import { getPool } from "../../db/_shared/index.js";
import { MASTER_STATUSES } from "../../types/masters.js";
import type { ProductMatchCandidate } from "../../types/rfq.js";

const pool = getPool();

type SupplierHitRow = { supplier_id: string | number; supplier_name: string };

const mapHit = (row: SupplierHitRow) => ({
  supplierId: Number(row.supplier_id),
  supplierName: row.supplier_name,
});

/** Trim, upper-case and collapse spaces so "ADNOC Gas " = "adnoc gas". */
export const customerKeyFor = (name: string) =>
  name.trim().replace(/\s+/g, " ").toUpperCase();

/** Letters and digits only, so "6GK5 204-2BC10" equals "6GK52042BC10". */
export const compactPartNumber = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Every manufacturer in the same group as the named one: itself, its parent,
 * its children and its siblings ("SIEMENS AG, KARLSRUHE" -> Siemens group).
 */
export const manufacturerGroupIdsByName = async (
  name: string,
): Promise<number[]> => {
  const trimmed = name.trim();
  if (!trimmed) return [];
  const { rows } = await pool.query<{ id: string | number }>(
    `
      WITH named AS (
        SELECT id, COALESCE(parent_id, id) AS root
        FROM manufacturers
        WHERE LOWER(name) = LOWER($1)
      )
      SELECT DISTINCT m.id
      FROM manufacturers m
      INNER JOIN named n ON COALESCE(m.parent_id, m.id) = n.root
      WHERE m.status = '${MASTER_STATUSES.ACTIVE}'
    `,
    [trimmed],
  );
  return rows.map((row) => Number(row.id));
};

export const manufacturerGroupIdsById = async (
  manufacturerId: number,
): Promise<number[]> => {
  const { rows } = await pool.query<{ id: string | number }>(
    `
      WITH named AS (
        SELECT COALESCE(parent_id, id) AS root FROM manufacturers WHERE id = $1
      )
      SELECT DISTINCT m.id
      FROM manufacturers m
      INNER JOIN named n ON COALESCE(m.parent_id, m.id) = n.root
    `,
    [manufacturerId],
  );
  return rows.length ? rows.map((row) => Number(row.id)) : [manufacturerId];
};

/** Suppliers that sell any maker in the group (optionally spares channels only). */
export const listSuppliersForManufacturerGroup = async (
  manufacturerIds: number[],
  sparesOnly = false,
) => {
  if (!manufacturerIds.length) return [];
  const { rows } = await pool.query<SupplierHitRow>(
    `
      SELECT DISTINCT s.id AS supplier_id, s.name AS supplier_name
      FROM suppliers s
      LEFT JOIN supplier_manufacturers sm ON sm.supplier_id = s.id
      WHERE s.status = '${MASTER_STATUSES.ACTIVE}'
        AND (
          (sm.manufacturer_id = ANY($1::int[]) AND (NOT $2 OR sm.spares_authorized))
          OR (NOT $2 AND s.manufacturer_id = ANY($1::int[]))
        )
      ORDER BY s.name
    `,
    [manufacturerIds, sparesOnly],
  );
  return rows.map(mapHit);
};

/** Suppliers whose categories cover the item's category word (e.g. VALVE). */
export const listSuppliersForCategory = async (category: string) => {
  const word = category.split(/[,/]/)[0]?.trim() ?? "";
  if (word.length < 3) return [];
  const { rows } = await pool.query<SupplierHitRow>(
    `
      SELECT DISTINCT s.id AS supplier_id, s.name AS supplier_name
      FROM supplier_categories sc
      INNER JOIN suppliers s ON s.id = sc.supplier_id
      WHERE s.status = '${MASTER_STATUSES.ACTIVE}'
        AND (UPPER(sc.category) = UPPER($1) OR UPPER($1) LIKE UPPER(sc.category) || '%')
      ORDER BY s.name
    `,
    [word],
  );
  return rows.map(mapHit);
};

export const findRememberedProduct = async (
  customerKey: string,
  materialCodes: string[],
): Promise<{ productId: number; manufacturerId: number | null } | undefined> => {
  const codes = materialCodes.map((code) => code.trim()).filter(Boolean);
  if (!customerKey || !codes.length) return undefined;
  const { rows } = await pool.query<{
    product_id: string | number;
    manufacturer_id: string | number | null;
  }>(
    `
      SELECT c.product_id, c.manufacturer_id
      FROM customer_material_codes c
      INNER JOIN products p ON p.id = c.product_id
      WHERE c.customer_key = $1
        AND c.material_code = ANY($2::text[])
        AND p.status = '${MASTER_STATUSES.ACTIVE}'
      ORDER BY c.confirmed_at DESC
      LIMIT 1
    `,
    [customerKey, codes],
  );
  const row = rows[0];
  if (!row) return undefined;
  return {
    productId: Number(row.product_id),
    manufacturerId:
      row.manufacturer_id === null ? null : Number(row.manufacturer_id),
  };
};

/** A remembered product as a match candidate (its maker, else its first maker). */
export const findProductCandidate = async (
  productId: number,
  manufacturerId: number | null,
): Promise<ProductMatchCandidate | undefined> => {
  const { rows } = await pool.query<{
    product_id: string | number;
    manufacturer_id: string | number;
    product_name: string;
    manufacturer_name: string;
    part_number: string;
  }>(
    `
      SELECT pm.product_id, pm.manufacturer_id, p.part_description AS product_name,
             m.name AS manufacturer_name, pm.part_number
      FROM product_manufacturers pm
      INNER JOIN products p ON p.id = pm.product_id
      INNER JOIN manufacturers m ON m.id = pm.manufacturer_id
      WHERE pm.product_id = $1 AND p.status = '${MASTER_STATUSES.ACTIVE}'
      ORDER BY (pm.manufacturer_id = $2) DESC NULLS LAST, pm.id ASC
      LIMIT 1
    `,
    [productId, manufacturerId],
  );
  const row = rows[0];
  if (!row) return undefined;
  return {
    productId: Number(row.product_id),
    manufacturerId: Number(row.manufacturer_id),
    productName: row.product_name ?? "",
    manufacturerName: row.manufacturer_name ?? "",
    partNumber: row.part_number ?? "",
    exact: true,
  };
};

export const rememberCustomerCode = async (
  customerKey: string,
  materialCode: string,
  productId: number,
  manufacturerId: number | null,
): Promise<void> => {
  if (!customerKey || !materialCode.trim()) return;
  await pool.query(
    `
      INSERT INTO customer_material_codes (customer_key, material_code, product_id, manufacturer_id)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (customer_key, material_code) DO UPDATE SET
        product_id = EXCLUDED.product_id,
        manufacturer_id = EXCLUDED.manufacturer_id,
        confirmed_at = NOW()
    `,
    [customerKey, materialCode.trim(), productId, manufacturerId],
  );
};
