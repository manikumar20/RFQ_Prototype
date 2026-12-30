import { getPool, withTransaction } from "../../db/_shared/index.js";
import {
  pagingFromQuery,
  type ListPagingQuery,
  type PagedList,
} from "../../db/_shared/paging.js";
import type {
  MasterStatus,
  Supplier,
  SupplierApprovalStatus,
  SupplierCapabilities,
  SupplierCapabilitiesInput,
  SupplierInput,
  SupplierType,
} from "../../types/masters.js";

const pool = getPool();

type SupplierRow = {
  id: string | number;
  name: string;
  supplier_type: SupplierType;
  country: string;
  region: string;
  is_manufacturer: boolean;
  manufacturer_id: string | number | null;
  manufacturer_name: string | null;
  website: string;
  email: string;
  status: MasterStatus;
  approval_status: SupplierApprovalStatus;
};

const mapSupplier = (row: SupplierRow): Supplier => ({
  id: Number(row.id),
  name: row.name,
  supplierType: row.supplier_type,
  country: row.country ?? "",
  region: row.region ?? "",
  isManufacturer: Boolean(row.is_manufacturer),
  manufacturerId:
    row.manufacturer_id === null || row.manufacturer_id === undefined
      ? null
      : Number(row.manufacturer_id),
  manufacturerName: row.manufacturer_name,
  website: row.website ?? "",
  email: row.email ?? "",
  status: row.status,
  approvalStatus: row.approval_status,
});

const supplierSelect = `
  SELECT
    s.id,
    s.name,
    s.supplier_type,
    s.country,
    s.region,
    s.is_manufacturer,
    s.manufacturer_id,
    m.name AS manufacturer_name,
    s.website,
    s.email,
    s.status,
    s.approval_status
  FROM suppliers s
  LEFT JOIN manufacturers m ON m.id = s.manufacturer_id
`;

const supplierListWhere = (query: ListPagingQuery) => {
  const conditions: string[] = [];
  const values: unknown[] = [];
  let index = 1;

  const search = query.q?.trim();
  if (search) {
    conditions.push(`(s.id::text ILIKE $${index} OR s.name ILIKE $${index})`);
    values.push(`%${search}%`);
    index += 1;
  }

  const country = query.country?.trim();
  if (country) {
    conditions.push(`s.country = $${index++}`);
    values.push(country);
  }

  const status = query.status?.trim();
  if (status) {
    conditions.push(`s.status = $${index++}`);
    values.push(status);
  }

  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
    values,
    nextIndex: index,
  };
};

export const listSuppliers = async (
  query: ListPagingQuery = {},
): Promise<PagedList<Supplier>> => {
  const { page, pageSize, offset } = pagingFromQuery(query);
  const { where, values, nextIndex } = supplierListWhere(query);
  const countResult = await pool.query<{ total: string | number }>(
    `SELECT COUNT(*)::int AS total FROM suppliers s ${where}`,
    values,
  );
  const { rows } = await pool.query<SupplierRow>(
    `${supplierSelect} ${where} ORDER BY LOWER(s.name) LIMIT $${nextIndex} OFFSET $${nextIndex + 1}`,
    [...values, pageSize, offset],
  );
  return {
    items: rows.map(mapSupplier),
    total: Number(countResult.rows[0]?.total ?? 0),
    page,
    pageSize,
  };
};

export const findSupplierById = async (
  supplierId: number,
): Promise<Supplier | undefined> => {
  const { rows } = await pool.query<SupplierRow>(
    `${supplierSelect} WHERE s.id = $1`,
    [supplierId],
  );
  const row = rows[0];
  return row ? mapSupplier(row) : undefined;
};

export const insertSupplier = async (
  input: SupplierInput,
): Promise<Supplier> => {
  const manufacturerId =
    input.isManufacturer && input.manufacturerId ? input.manufacturerId : null;
  const { rows } = await pool.query<{ id: string | number }>(
    `
      INSERT INTO suppliers (
        name,
        supplier_type,
        country,
        region,
        is_manufacturer,
        manufacturer_id,
        website,
        email,
        status,
        approval_status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, 'PROVISIONAL'))
      RETURNING id
    `,
    [
      input.name.trim(),
      input.supplierType,
      input.country.trim(),
      input.region.trim(),
      input.isManufacturer,
      manufacturerId,
      input.website.trim(),
      input.email.trim(),
      input.status,
      input.approvalStatus ?? null,
    ],
  );
  const created = await findSupplierById(Number(rows[0]?.id));
  if (!created) {
    throw new Error("Supplier insert did not return a row.");
  }
  return created;
};

export const updateSupplier = async (
  supplierId: number,
  input: SupplierInput,
): Promise<Supplier | undefined> => {
  const manufacturerId =
    input.isManufacturer && input.manufacturerId ? input.manufacturerId : null;
  const { rowCount } = await pool.query(
    `
      UPDATE suppliers
      SET
        name = $2,
        supplier_type = $3,
        country = $4,
        region = $5,
        is_manufacturer = $6,
        manufacturer_id = $7,
        website = $8,
        email = $9,
        status = $10,
        approval_status = COALESCE($11, approval_status),
        updated_at = NOW()
      WHERE id = $1
    `,
    [
      supplierId,
      input.name.trim(),
      input.supplierType,
      input.country.trim(),
      input.region.trim(),
      input.isManufacturer,
      manufacturerId,
      input.website.trim(),
      input.email.trim(),
      input.status,
      input.approvalStatus ?? null,
    ],
  );
  if (!rowCount) return undefined;
  return findSupplierById(supplierId);
};

export const deleteSupplier = async (supplierId: number): Promise<boolean> => {
  const result = await pool.query(`DELETE FROM suppliers WHERE id = $1`, [
    supplierId,
  ]);
  return Boolean(result.rowCount);
};

export const findSupplierCapabilities = async (
  supplierId: number,
): Promise<SupplierCapabilities> => {
  const [makers, categories] = await Promise.all([
    pool.query<{
      manufacturer_id: string | number;
      manufacturer_name: string;
      spares_authorized: boolean;
    }>(
      `
        SELECT sm.manufacturer_id, m.name AS manufacturer_name, sm.spares_authorized
        FROM supplier_manufacturers sm
        INNER JOIN manufacturers m ON m.id = sm.manufacturer_id
        WHERE sm.supplier_id = $1
        ORDER BY LOWER(m.name)
      `,
      [supplierId],
    ),
    pool.query<{ category: string }>(
      `SELECT category FROM supplier_categories WHERE supplier_id = $1 ORDER BY UPPER(category)`,
      [supplierId],
    ),
  ]);
  return {
    manufacturers: makers.rows.map((row) => ({
      manufacturerId: Number(row.manufacturer_id),
      manufacturerName: row.manufacturer_name,
      sparesAuthorized: Boolean(row.spares_authorized),
    })),
    categories: categories.rows.map((row) => row.category),
  };
};

export const replaceSupplierCapabilities = (
  supplierId: number,
  input: SupplierCapabilitiesInput,
): Promise<void> =>
  withTransaction(async () => {
    await pool.query(`DELETE FROM supplier_manufacturers WHERE supplier_id = $1`, [supplierId]);
    await pool.query(`DELETE FROM supplier_categories WHERE supplier_id = $1`, [supplierId]);
    for (const maker of input.manufacturers) {
      await pool.query(
        `
          INSERT INTO supplier_manufacturers (supplier_id, manufacturer_id, spares_authorized)
          VALUES ($1, $2, $3)
          ON CONFLICT (supplier_id, manufacturer_id) DO UPDATE SET spares_authorized = EXCLUDED.spares_authorized
        `,
        [supplierId, maker.manufacturerId, maker.sparesAuthorized],
      );
    }
    for (const category of input.categories) {
      await pool.query(
        `INSERT INTO supplier_categories (supplier_id, category) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [supplierId, category.trim().toUpperCase()],
      );
    }
  });
