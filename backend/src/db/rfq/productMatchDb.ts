import { getPool } from "../../db/_shared/index.js";
import {
  PRODUCT_MATCH_METHODS,
  PRODUCT_MATCH_STATUSES,
} from "../../services/rfq/rfqConstants.js";
import type {
  LineProductMatch,
  ProductMatchMethod,
  ProductMatchStatus,
} from "../../types/rfq.js";

const pool = getPool();

type MatchRow = {
  rfq_line_item_id: string | number;
  option_index: string | number;
  product_id: string | number | null;
  manufacturer_id: string | number | null;
  product_name: string;
  manufacturer_name: string;
  part_number: string;
  match_method: ProductMatchMethod;
  match_status: ProductMatchStatus;
};

const mapMatch = (row: MatchRow): LineProductMatch => ({
  optionIndex: Number(row.option_index),
  productId:
    row.product_id === null || row.product_id === undefined
      ? null
      : Number(row.product_id),
  manufacturerId:
    row.manufacturer_id === null || row.manufacturer_id === undefined
      ? null
      : Number(row.manufacturer_id),
  productName: row.product_name ?? "",
  manufacturerName: row.manufacturer_name ?? "",
  partNumber: row.part_number ?? "",
  matchMethod: row.match_method ?? PRODUCT_MATCH_METHODS.NONE,
  matchStatus: row.match_status ?? PRODUCT_MATCH_STATUSES.NONE,
});

export const listProductMatchesForLines = async (
  lineItemIds: number[],
): Promise<Map<number, LineProductMatch[]>> => {
  const grouped = new Map<number, LineProductMatch[]>();
  if (!lineItemIds.length) return grouped;

  const { rows } = await pool.query<MatchRow>(
    `
      SELECT
        matches.rfq_line_item_id,
        matches.option_index,
        matches.product_id,
        matches.manufacturer_id,
        COALESCE(products.part_description, matches.product_name) AS product_name,
        COALESCE(manufacturers.name, matches.manufacturer_name) AS manufacturer_name,
        COALESCE(links.part_number, matches.part_number) AS part_number,
        matches.match_method,
        matches.match_status
      FROM rfq_line_item_product_matches matches
      LEFT JOIN products
        ON products.id = matches.product_id
      LEFT JOIN manufacturers
        ON manufacturers.id = matches.manufacturer_id
      LEFT JOIN product_manufacturers links
        ON links.product_id = matches.product_id
       AND links.manufacturer_id = matches.manufacturer_id
      WHERE matches.rfq_line_item_id = ANY($1::int[])
      ORDER BY matches.option_index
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

export const upsertProductMatch = async (
  lineItemId: number,
  match: LineProductMatch,
): Promise<LineProductMatch> => {
  const { rows } = await pool.query<MatchRow>(
    `
      INSERT INTO rfq_line_item_product_matches (
        rfq_line_item_id,
        option_index,
        product_id,
        manufacturer_id,
        product_name,
        manufacturer_name,
        part_number,
        match_method,
        match_status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (rfq_line_item_id, option_index)
      DO UPDATE SET
        product_id = EXCLUDED.product_id,
        manufacturer_id = EXCLUDED.manufacturer_id,
        product_name = EXCLUDED.product_name,
        manufacturer_name = EXCLUDED.manufacturer_name,
        part_number = EXCLUDED.part_number,
        match_method = EXCLUDED.match_method,
        match_status = EXCLUDED.match_status,
        updated_at = NOW()
      RETURNING
        rfq_line_item_id,
        option_index,
        product_id,
        manufacturer_id,
        product_name,
        manufacturer_name,
        part_number,
        match_method,
        match_status
    `,
    [
      lineItemId,
      match.optionIndex,
      match.productId,
      match.manufacturerId,
      match.productName,
      match.manufacturerName,
      match.partNumber,
      match.matchMethod,
      match.matchStatus,
    ],
  );
  const saved = rows[0];
  if (!saved) throw new Error("Failed to save product match.");
  return mapMatch(saved);
};

export const deleteProductMatchesBeyond = async (
  lineItemId: number,
  optionCount: number,
): Promise<void> => {
  await pool.query(
    `
      DELETE FROM rfq_line_item_product_matches
      WHERE rfq_line_item_id = $1
        AND option_index >= $2
    `,
    [lineItemId, optionCount],
  );
};
