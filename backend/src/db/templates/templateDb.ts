import type { PoolClient } from "pg";
import {
  DEFAULT_TEMPLATE_FIELDS,
  findLineField,
} from "../../config/fieldCatalog.js";
import { getPool } from "../../db/_shared/index.js";
import {
  FIELD_DATA_TYPES,
  FIELD_MATCH_ROLES,
  TEMPLATE_STATUSES,
  type FieldDataType,
  type FieldRequiredMode,
  type LineItemTemplate,
  type TemplateField,
  type TemplateFieldInput,
  type TemplateInput,
  type TemplateStatus,
} from "../../types/templates.js";

const pool = getPool();

type TemplateRow = {
  id: string | number;
  name: string;
  description: string;
  is_default: boolean;
  is_primary: boolean;
  status: TemplateStatus;
  rfq_count: string | number;
  created_at: Date | string;
  updated_at: Date | string;
};

type TemplateFieldRow = {
  template_id: string | number;
  field_key: string;
  required: FieldRequiredMode;
  show_to_supplier: boolean;
  sort_order: number;
  custom_label: string | null;
  custom_data_type: FieldDataType | null;
  custom_description: string | null;
  custom_match_role: string | null;
};

const toIso = (value: Date | string) =>
  value instanceof Date ? value.toISOString() : value;

/**
 * Catalogue fields take their details from code; template-specific fields
 * from their own columns. A catalogue key no longer in code is dropped.
 */
const mapTemplateField = (row: TemplateFieldRow): TemplateField | undefined => {
  if (row.custom_label) {
    return {
      key: row.field_key,
      label: row.custom_label,
      dataType: row.custom_data_type ?? FIELD_DATA_TYPES.TEXT,
      isDefault: false,
      matchRole: row.custom_match_role ?? FIELD_MATCH_ROLES.NONE,
      description: row.custom_description ?? "",
      supplierShareable: true,
      sortOrder: Number(row.sort_order ?? 0),
      required: row.required,
      showToSupplier: Boolean(row.show_to_supplier),
      isCustom: true,
    };
  }
  const entry = findLineField(row.field_key);
  if (!entry) return undefined;
  return {
    ...entry,
    required: row.required,
    showToSupplier: Boolean(row.show_to_supplier),
    sortOrder: Number(row.sort_order ?? entry.sortOrder),
  };
};

const templateSelect = `
  SELECT
    t.id,
    t.name,
    t.description,
    t.is_default,
    t.is_primary,
    t.status,
    t.created_at,
    t.updated_at,
    (SELECT COUNT(*)::int FROM rfqs r WHERE r.template_id = t.id) AS rfq_count
  FROM line_item_templates t
`;

const withFields = async (
  rows: TemplateRow[],
): Promise<LineItemTemplate[]> => {
  if (!rows.length) return [];
  const ids = rows.map((row) => Number(row.id));
  const { rows: fieldRows } = await pool.query<TemplateFieldRow>(
    `
      SELECT template_id, field_key, required, show_to_supplier, sort_order,
             custom_label, custom_data_type, custom_description, custom_match_role
      FROM line_item_template_fields
      WHERE template_id = ANY($1::int[])
      ORDER BY sort_order ASC, field_key ASC
    `,
    [ids],
  );
  const byTemplate = new Map<number, TemplateField[]>();
  fieldRows.forEach((row) => {
    const field = mapTemplateField(row);
    if (!field) return;
    const id = Number(row.template_id);
    const list = byTemplate.get(id) ?? [];
    list.push(field);
    byTemplate.set(id, list);
  });
  return rows.map((row) => ({
    id: Number(row.id),
    name: row.name,
    description: row.description ?? "",
    isDefault: Boolean(row.is_default),
    isPrimary: Boolean(row.is_primary),
    status: row.status,
    fields: row.is_default
      ? DEFAULT_TEMPLATE_FIELDS
      : (byTemplate.get(Number(row.id)) ?? []),
    rfqCount: Number(row.rfq_count ?? 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }));
};

export const listTemplates = async (
  includeInactive: boolean,
): Promise<LineItemTemplate[]> => {
  const { rows } = await pool.query<TemplateRow>(
    `${templateSelect}
      ${includeInactive ? "" : `WHERE t.status = '${TEMPLATE_STATUSES.ACTIVE}'`}
      ORDER BY t.is_primary DESC, t.is_default DESC, LOWER(t.name) ASC`,
  );
  return withFields(rows);
};

export const findTemplateById = async (
  templateId: number,
): Promise<LineItemTemplate | undefined> => {
  const { rows } = await pool.query<TemplateRow>(
    `${templateSelect} WHERE t.id = $1`,
    [templateId],
  );
  const [template] = await withFields(rows);
  return template;
};

export const findDefaultTemplate = async (): Promise<
  LineItemTemplate | undefined
> => {
  const { rows } = await pool.query<TemplateRow>(
    `${templateSelect} WHERE t.is_default LIMIT 1`,
  );
  const [template] = await withFields(rows);
  return template;
};

const replaceFields = async (
  client: PoolClient,
  templateId: number,
  fields: TemplateFieldInput[],
) => {
  await client.query(
    `DELETE FROM line_item_template_fields WHERE template_id = $1`,
    [templateId],
  );
  for (const [index, field] of fields.entries()) {
    await client.query(
      `
        INSERT INTO line_item_template_fields (
          template_id, field_key, required, show_to_supplier, sort_order,
          custom_label, custom_data_type, custom_description, custom_match_role
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        templateId,
        field.key,
        field.required,
        field.showToSupplier,
        index + 1,
        field.custom?.label ?? null,
        field.custom?.dataType ?? null,
        field.custom?.description ?? null,
        field.custom?.matchRole ?? null,
      ],
    );
  }
};

const inTransaction = async <T>(
  run: (client: PoolClient) => Promise<T>,
): Promise<T> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const insertTemplate = async (
  input: TemplateInput,
  userId: number,
): Promise<LineItemTemplate> => {
  const templateId = await inTransaction(async (client) => {
    const { rows } = await client.query<{ id: string | number }>(
      `
        INSERT INTO line_item_templates (name, description, status, created_by, updated_by)
        VALUES ($1, $2, $3, $4, $4)
        RETURNING id
      `,
      [input.name.trim(), input.description.trim(), input.status, userId],
    );
    const id = Number(rows[0]?.id);
    await replaceFields(client, id, input.fields);
    return id;
  });
  const created = await findTemplateById(templateId);
  if (!created) throw new Error("Template insert did not return a row.");
  return created;
};

export const updateTemplate = async (
  templateId: number,
  input: TemplateInput,
  userId: number,
): Promise<LineItemTemplate | undefined> => {
  const found = await inTransaction(async (client) => {
    const { rowCount } = await client.query(
      `
        UPDATE line_item_templates
        SET name = $2, description = $3, status = $4, updated_by = $5, updated_at = NOW()
        WHERE id = $1
      `,
      [templateId, input.name.trim(), input.description.trim(), input.status, userId],
    );
    if (!rowCount) return false;
    await replaceFields(client, templateId, input.fields);
    return true;
  });
  return found ? findTemplateById(templateId) : undefined;
};

export const setTemplateStatus = async (
  templateId: number,
  status: TemplateStatus,
  userId: number,
): Promise<boolean> => {
  const { rowCount } = await pool.query(
    `
      UPDATE line_item_templates
      SET status = $2, updated_by = $3, updated_at = NOW()
      WHERE id = $1
    `,
    [templateId, status, userId],
  );
  return (rowCount ?? 0) > 0;
};

/** Makes this template the only primary one, or clears it. */
export const setTemplatePrimary = async (
  templateId: number,
  isPrimary: boolean,
  userId: number,
): Promise<void> => {
  await inTransaction(async (client) => {
    if (isPrimary) {
      await client.query(
        `UPDATE line_item_templates SET is_primary = FALSE WHERE is_primary AND id <> $1`,
        [templateId],
      );
    }
    await client.query(
      `
        UPDATE line_item_templates
        SET is_primary = $2, updated_by = $3, updated_at = NOW()
        WHERE id = $1
      `,
      [templateId, isPrimary, userId],
    );
  });
};
