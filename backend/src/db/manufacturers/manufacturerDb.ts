import { getPool } from "../../db/_shared/index.js";
import {
  pagingFromQuery,
  type ListPagingQuery,
  type PagedList,
} from "../../db/_shared/paging.js";
import type {
  Manufacturer,
  ManufacturerInput,
  MasterStatus,
} from "../../types/masters.js";

const pool = getPool();

type ManufacturerRow = {
  id: string | number;
  name: string;
  country: string;
  can_sell_directly: boolean;
  notes: string;
  status: MasterStatus;
  parent_id: string | number | null;
  parent_name: string | null;
};

const mapManufacturer = (row: ManufacturerRow): Manufacturer => ({
  id: Number(row.id),
  name: row.name,
  country: row.country ?? "",
  canSellDirectly: Boolean(row.can_sell_directly),
  notes: row.notes ?? "",
  status: row.status,
  parentId: row.parent_id === null || row.parent_id === undefined ? null : Number(row.parent_id),
  parentName: row.parent_name ?? null,
});

const manufacturerListWhere = (query: ListPagingQuery) => {
  const conditions: string[] = [];
  const values: unknown[] = [];
  let index = 1;

  const search = query.q?.trim();
  if (search) {
    conditions.push(`(id::text ILIKE $${index} OR name ILIKE $${index})`);
    values.push(`%${search}%`);
    index += 1;
  }

  const country = query.country?.trim();
  if (country) {
    conditions.push(`country = $${index++}`);
    values.push(country);
  }

  const status = query.status?.trim();
  if (status) {
    conditions.push(`status = $${index++}`);
    values.push(status);
  }

  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
    values,
    nextIndex: index,
  };
};

export const listManufacturers = async (
  query: ListPagingQuery = {},
): Promise<PagedList<Manufacturer>> => {
  const { page, pageSize, offset } = pagingFromQuery(query);
  const { where, values, nextIndex } = manufacturerListWhere(query);
  const countResult = await pool.query<{ total: string | number }>(
    `SELECT COUNT(*)::int AS total FROM manufacturers ${where}`,
    values,
  );
  const { rows } = await pool.query<ManufacturerRow>(
    `
      SELECT id, name, country, can_sell_directly, notes, status, parent_id,
        (SELECT p.name FROM manufacturers p WHERE p.id = manufacturers.parent_id) AS parent_name
      FROM manufacturers
      ${where}
      ORDER BY LOWER(name)
      LIMIT $${nextIndex} OFFSET $${nextIndex + 1}
    `,
    [...values, pageSize, offset],
  );
  return {
    items: rows.map(mapManufacturer),
    total: Number(countResult.rows[0]?.total ?? 0),
    page,
    pageSize,
  };
};

export const findManufacturerById = async (
  manufacturerId: number,
): Promise<Manufacturer | undefined> => {
  const { rows } = await pool.query<ManufacturerRow>(
    `
      SELECT id, name, country, can_sell_directly, notes, status, parent_id,
        (SELECT p.name FROM manufacturers p WHERE p.id = manufacturers.parent_id) AS parent_name
      FROM manufacturers
      WHERE id = $1
    `,
    [manufacturerId],
  );
  const row = rows[0];
  return row ? mapManufacturer(row) : undefined;
};

export const insertManufacturer = async (
  input: ManufacturerInput,
): Promise<Manufacturer> => {
  const { rows } = await pool.query<ManufacturerRow>(
    `
      INSERT INTO manufacturers (name, country, can_sell_directly, notes, status, parent_id)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, name, country, can_sell_directly, notes, status, parent_id,
        (SELECT p.name FROM manufacturers p WHERE p.id = manufacturers.parent_id) AS parent_name
    `,
    [
      input.name.trim(),
      input.country.trim(),
      input.canSellDirectly,
      input.notes.trim(),
      input.status,
      input.parentId ?? null,
    ],
  );
  return mapManufacturer(rows[0]);
};

export const updateManufacturer = async (
  manufacturerId: number,
  input: ManufacturerInput,
): Promise<Manufacturer | undefined> => {
  const { rows } = await pool.query<ManufacturerRow>(
    `
      UPDATE manufacturers
      SET
        name = $2,
        country = $3,
        can_sell_directly = $4,
        notes = $5,
        status = $6,
        -- Forms that do not send parentId keep the stored group.
        parent_id = CASE WHEN $7 THEN $8::int ELSE parent_id END,
        updated_at = NOW()
      WHERE id = $1
      RETURNING id, name, country, can_sell_directly, notes, status, parent_id,
        (SELECT p.name FROM manufacturers p WHERE p.id = manufacturers.parent_id) AS parent_name
    `,
    [
      manufacturerId,
      input.name.trim(),
      input.country.trim(),
      input.canSellDirectly,
      input.notes.trim(),
      input.status,
      input.parentId !== undefined,
      input.parentId ?? null,
    ],
  );
  const row = rows[0];
  return row ? mapManufacturer(row) : undefined;
};

/** Number of manufacturers grouped under this one. */
export const countManufacturerChildren = async (manufacturerId: number) => {
  const { rows } = await pool.query<{ total: string | number }>(
    `SELECT COUNT(*)::int AS total FROM manufacturers WHERE parent_id = $1`,
    [manufacturerId],
  );
  return Number(rows[0]?.total ?? 0);
};

export const deleteManufacturer = async (
  manufacturerId: number,
): Promise<boolean> => {
  const result = await pool.query(`DELETE FROM manufacturers WHERE id = $1`, [
    manufacturerId,
  ]);
  return Boolean(result.rowCount);
};
