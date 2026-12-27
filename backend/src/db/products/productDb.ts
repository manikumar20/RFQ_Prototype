import type { PoolClient } from "pg";
import { getPool } from "../../db/_shared/index.js";
import { MASTER_STATUSES } from "../../types/masters.js";
import {
  pagingFromQuery,
  type ListPagingQuery,
  type PagedList,
} from "../../db/_shared/paging.js";
import type {
  MasterStatus,
  Product,
  ProductInput,
  ProductManufacturerLink,
  ProductSupplierLink,
} from "../../types/masters.js";
import type { ProductMatchCandidate } from "../../types/rfq.js";

const pool = getPool();

type ProductRow = {
  id: string | number;
  part_description: string;
  category: string;
  model: string;
  technical_specification: string;
  status: MasterStatus;
  manufacturer_count: string | number;
  supplier_count: string | number;
};

type ManufacturerLinkRow = {
  product_id: string | number;
  manufacturer_id: string | number;
  manufacturer_name: string;
  part_number: string;
};

type SupplierLinkRow = {
  product_id: string | number;
  supplier_id: string | number;
  supplier_name: string;
};

const mapBaseProduct = (row: ProductRow): Product => ({
  id: Number(row.id),
  partDescription: row.part_description ?? "",
  category: row.category ?? "",
  model: row.model ?? "",
  technicalSpecification: row.technical_specification ?? "",
  status: row.status,
  manufacturerName: "",
  partNumber: "",
  manufacturerCount: Number(row.manufacturer_count ?? 0),
  supplierCount: Number(row.supplier_count ?? 0),
  manufacturers: [],
  suppliers: [],
});

const productSelect = `
  SELECT
    p.id,
    p.part_description,
    p.category,
    p.model,
    p.technical_specification,
    p.status,
    (
      SELECT COUNT(*)::int
      FROM product_manufacturers makers
      WHERE makers.product_id = p.id
    ) AS manufacturer_count,
    (
      SELECT COUNT(*)::int
      FROM product_suppliers sellers
      WHERE sellers.product_id = p.id
    ) AS supplier_count
  FROM products p
`;

const loadLinks = async (productIds: number[]) => {
  if (productIds.length === 0) {
    return {
      manufacturers: new Map<number, ProductManufacturerLink[]>(),
      suppliers: new Map<number, ProductSupplierLink[]>(),
    };
  }

  const makerResult = await pool.query<ManufacturerLinkRow>(
    `
      SELECT
        pm.product_id,
        pm.manufacturer_id,
        m.name AS manufacturer_name,
        pm.part_number
      FROM product_manufacturers pm
      INNER JOIN manufacturers m ON m.id = pm.manufacturer_id
      WHERE pm.product_id = ANY($1::int[])
      ORDER BY LOWER(m.name)
    `,
    [productIds],
  );
  const supplierResult = await pool.query<SupplierLinkRow>(
    `
      SELECT
        ps.product_id,
        ps.supplier_id,
        s.name AS supplier_name
      FROM product_suppliers ps
      INNER JOIN suppliers s ON s.id = ps.supplier_id
      WHERE ps.product_id = ANY($1::int[])
      ORDER BY LOWER(s.name)
    `,
    [productIds],
  );

  const manufacturers = new Map<number, ProductManufacturerLink[]>();
  makerResult.rows.forEach((row) => {
    const productId = Number(row.product_id);
    const current = manufacturers.get(productId) ?? [];
    current.push({
      manufacturerId: Number(row.manufacturer_id),
      manufacturerName: row.manufacturer_name,
      partNumber: row.part_number,
    });
    manufacturers.set(productId, current);
  });

  const suppliers = new Map<number, ProductSupplierLink[]>();
  supplierResult.rows.forEach((row) => {
    const productId = Number(row.product_id);
    const current = suppliers.get(productId) ?? [];
    current.push({
      supplierId: Number(row.supplier_id),
      supplierName: row.supplier_name,
    });
    suppliers.set(productId, current);
  });

  return { manufacturers, suppliers };
};

const withLinks = async (products: Product[]): Promise<Product[]> => {
  const links = await loadLinks(products.map((product) => product.id));
  return products.map((product) => {
    const manufacturers = links.manufacturers.get(product.id) ?? [];
    return {
      ...product,
      manufacturerName: manufacturers
        .map((link) => link.manufacturerName)
        .join(", "),
      partNumber: manufacturers.map((link) => link.partNumber).join(", "),
      manufacturers,
      suppliers: links.suppliers.get(product.id) ?? [],
    };
  });
};

const replaceLinks = async (
  client: PoolClient,
  productId: number,
  input: ProductInput,
) => {
  await client.query(
    `DELETE FROM product_manufacturers WHERE product_id = $1`,
    [productId],
  );
  await client.query(`DELETE FROM product_suppliers WHERE product_id = $1`, [
    productId,
  ]);

  for (const link of input.manufacturers) {
    await client.query(
      `
        INSERT INTO product_manufacturers (
          product_id,
          manufacturer_id,
          part_number
        )
        VALUES ($1, $2, $3)
      `,
      [productId, link.manufacturerId, link.partNumber.trim()],
    );
  }

  const supplierIds = [...new Set(input.supplierIds)];
  for (const supplierId of supplierIds) {
    await client.query(
      `
        INSERT INTO product_suppliers (product_id, supplier_id)
        VALUES ($1, $2)
      `,
      [productId, supplierId],
    );
  }
};

const productListWhere = (query: ListPagingQuery) => {
  const conditions: string[] = [];
  const values: unknown[] = [];
  let index = 1;

  const search = query.q?.trim();
  if (search) {
    conditions.push(
      `(
        p.id::text ILIKE $${index}
        OR p.part_description ILIKE $${index}
        OR EXISTS (
          SELECT 1
          FROM product_manufacturers pm
          INNER JOIN manufacturers m ON m.id = pm.manufacturer_id
          WHERE pm.product_id = p.id
            AND (
              m.id::text ILIKE $${index}
              OR m.name ILIKE $${index}
              OR pm.part_number ILIKE $${index}
            )
        )
      )`,
    );
    values.push(`%${search}%`);
    index += 1;
  }

  const country = query.country?.trim();
  if (country) {
    conditions.push(
      `EXISTS (
        SELECT 1
        FROM product_manufacturers pm
        INNER JOIN manufacturers m ON m.id = pm.manufacturer_id
        WHERE pm.product_id = p.id
          AND m.country = $${index}
      )`,
    );
    values.push(country);
    index += 1;
  }

  const status = query.status?.trim();
  if (status) {
    conditions.push(`p.status = $${index++}`);
    values.push(status);
  }

  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
    values,
    nextIndex: index,
  };
};

export const listProducts = async (
  query: ListPagingQuery = {},
): Promise<PagedList<Product>> => {
  const { page, pageSize, offset } = pagingFromQuery(query);
  const { where, values, nextIndex } = productListWhere(query);
  const countResult = await pool.query<{ total: string | number }>(
    `SELECT COUNT(*)::int AS total FROM products p ${where}`,
    values,
  );
  const { rows } = await pool.query<ProductRow>(
    `${productSelect} ${where} ORDER BY LOWER(p.part_description), p.id LIMIT $${nextIndex} OFFSET $${nextIndex + 1}`,
    [...values, pageSize, offset],
  );
  const items = await withLinks(rows.map(mapBaseProduct));
  return {
    items,
    total: Number(countResult.rows[0]?.total ?? 0),
    page,
    pageSize,
  };
};

export const findProductById = async (
  productId: number,
): Promise<Product | undefined> => {
  const { rows } = await pool.query<ProductRow>(
    `${productSelect} WHERE p.id = $1`,
    [productId],
  );
  const row = rows[0];
  if (!row) return undefined;
  const [product] = await withLinks([mapBaseProduct(row)]);
  return product;
};

export const insertProduct = async (input: ProductInput): Promise<Product> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string | number }>(
      `
        INSERT INTO products (
          part_description,
          category,
          model,
          technical_specification,
          status
        )
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id
      `,
      [
        input.partDescription.trim(),
        input.category.trim(),
        input.model.trim(),
        input.technicalSpecification.trim(),
        input.status,
      ],
    );
    const productId = Number(rows[0]?.id);
    await replaceLinks(client, productId, input);
    await client.query("COMMIT");
    const created = await findProductById(productId);
    if (!created) {
      throw new Error("Product insert did not return a row.");
    }
    return created;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const updateProduct = async (
  productId: number,
  input: ProductInput,
): Promise<Product | undefined> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rowCount } = await client.query(
      `
        UPDATE products
        SET
          part_description = $2,
          category = $3,
          model = $4,
          technical_specification = $5,
          status = $6,
          updated_at = NOW()
        WHERE id = $1
      `,
      [
        productId,
        input.partDescription.trim(),
        input.category.trim(),
        input.model.trim(),
        input.technicalSpecification.trim(),
        input.status,
      ],
    );
    if (!rowCount) {
      await client.query("ROLLBACK");
      return undefined;
    }
    await replaceLinks(client, productId, input);
    await client.query("COMMIT");
    return findProductById(productId);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const deleteProduct = async (productId: number): Promise<boolean> => {
  const result = await pool.query(`DELETE FROM products WHERE id = $1`, [
    productId,
  ]);
  return Boolean(result.rowCount);
};

/** Adds one supplier to a product's suppliers; keeps the others. */
export const linkProductSupplier = async (
  productId: number,
  supplierId: number,
): Promise<void> => {
  await pool.query(
    `
      INSERT INTO product_suppliers (product_id, supplier_id)
      VALUES ($1, $2)
      ON CONFLICT (product_id, supplier_id) DO NOTHING
    `,
    [productId, supplierId],
  );
};

type CandidateRow = {
  product_id: string | number;
  manufacturer_id: string | number;
  product_name: string;
  manufacturer_name: string;
  part_number: string;
};

const mapCandidate = (
  row: CandidateRow,
  exact: boolean,
): ProductMatchCandidate => ({
  productId: Number(row.product_id),
  manufacturerId: Number(row.manufacturer_id),
  productName: row.product_name ?? "",
  manufacturerName: row.manufacturer_name ?? "",
  partNumber: row.part_number ?? "",
  exact,
});

const candidateSelect = `
  SELECT
    pm.product_id,
    pm.manufacturer_id,
    p.part_description AS product_name,
    m.name AS manufacturer_name,
    pm.part_number
  FROM product_manufacturers pm
  INNER JOIN products p ON p.id = pm.product_id
  INNER JOIN manufacturers m ON m.id = pm.manufacturer_id
  WHERE p.status = '${MASTER_STATUSES.ACTIVE}'
    AND m.status = '${MASTER_STATUSES.ACTIVE}'
`;

/** Part numbers compared on letters and digits only ("6GK5 204-2BC10" = "6GK52042BC10"). */
const compactPart = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const COMPACT_PART_SQL = `regexp_replace(LOWER(pm.part_number), '[^a-z0-9]', '', 'g')`;
/** The maker or any maker in its group (parent / children / siblings). */
const MAKER_GROUP_SQL = `(
  LOWER(m.name) = LOWER($2)
  OR COALESCE(m.parent_id, m.id) IN (
    SELECT COALESCE(parent_id, id) FROM manufacturers WHERE LOWER(name) = LOWER($2)
  )
)`;

export const searchProductMatchCandidates = async (input: {
  manufacturer: string;
  partNumber: string;
  description: string;
  productName: string;
  /** OEM part number from the template, tried like a second part number. */
  oemPartNumber?: string;
  /** OEM model from the template, matched against products.model. */
  model?: string;
}): Promise<ProductMatchCandidate[]> => {
  const manufacturer = input.manufacturer.trim();
  const partNumber = input.partNumber.trim();
  const partKeys = [partNumber, input.oemPartNumber ?? ""]
    .map(compactPart)
    .filter((key, index, all) => key.length >= 3 && all.indexOf(key) === index);
  const text =
    [input.productName, input.description]
      .map((value) => value.trim())
      .find(Boolean) ?? "";

  const byKey = new Map<string, ProductMatchCandidate>();
  const remember = (rows: CandidateRow[], exact: boolean) => {
    rows.forEach((row) => {
      const mapped = mapCandidate(row, exact);
      const key = `${mapped.productId}:${mapped.manufacturerId}`;
      const current = byKey.get(key);
      if (!current || (exact && !current.exact)) byKey.set(key, mapped);
    });
  };

  if (partKeys.length && manufacturer) {
    const exact = await pool.query<CandidateRow>(
      `${candidateSelect}
        AND ${COMPACT_PART_SQL} = ANY($1::text[])
        AND ${MAKER_GROUP_SQL}
      LIMIT 5`,
      [partKeys, manufacturer],
    );
    remember(exact.rows, true);
    if (byKey.size === 1) return [...byKey.values()];
  }

  if (partKeys.length) {
    const samePart = await pool.query<CandidateRow>(
      `${candidateSelect}
        AND ${COMPACT_PART_SQL} = ANY($1::text[])
      LIMIT 15`,
      [partKeys],
    );
    remember(samePart.rows, false);
  }

  const model = (input.model ?? "").trim();
  if (model.length >= 3 && byKey.size !== 1) {
    const sameModel = await pool.query<CandidateRow>(
      `${candidateSelect}
        AND p.model <> ''
        AND (p.model ILIKE $1 OR $2 ILIKE '%' || p.model || '%')
      LIMIT 15`,
      [`%${model}%`, model],
    );
    remember(sameModel.rows, false);
  }

  if (manufacturer) {
    const sameMaker = await pool.query<CandidateRow>(
      `${candidateSelect}
        AND (
          m.name ILIKE $1
          OR $2 ILIKE '%' || m.name || '%'
        )
      LIMIT 15`,
      [`%${manufacturer}%`, manufacturer],
    );
    remember(sameMaker.rows, false);
  }

  if (text && byKey.size !== 1) {
    const like = `%${text}%`;
    const byText = await pool.query<CandidateRow>(
      `${candidateSelect}
        AND (
          p.part_description ILIKE $1
          OR p.model ILIKE $1
        )
      LIMIT 15`,
      [like],
    );
    remember(byText.rows, false);
  }

  return [...byKey.values()].slice(0, 15);
};
