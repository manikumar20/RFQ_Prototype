import {
  FIELD_LEVELS,
  listFieldCatalog,
  type FieldLevel,
} from "../../config/fieldCatalog.js";
import {
  findDefaultTemplate,
  findTemplateById,
  insertTemplate,
  listTemplates,
  setTemplatePrimary,
  setTemplateStatus,
  updateTemplate,
} from "../../db/templates/templateDb.js";
import type { AuthUser } from "../../types/auth.js";
import {
  CUSTOM_FIELD_PREFIX,
  FIELD_REQUIRED_MODES,
  TEMPLATE_STATUSES,
  type FieldCatalogEntry,
  type LineExtraFields,
  type LineItemTemplate,
  type TemplateField,
  type TemplateFieldInput,
  type TemplateInput,
} from "../../types/templates.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { isFilled, requiredFor } from "./extraFieldValues.js";
import { PG_ERROR_CODES } from "../../db/_shared/index.js";

const primaryCannotDeactivate = () =>
  AppError(
    HTTP_STATUS.BAD_REQUEST,
    "The primary template cannot be made inactive. Make another template primary first.",
    { code: "TEMPLATE_PRIMARY_LOCKED" },
  );

const templateNotFound = () =>
  AppError(HTTP_STATUS.NOT_FOUND, "Template not found.", {
    code: "TEMPLATE_NOT_FOUND",
  });

const uniqueNameConflict = (error: unknown) => {
  if (!(error instanceof Error) || !("code" in error)) return undefined;
  if ((error as { code?: string }).code !== PG_ERROR_CODES.UNIQUE_VIOLATION) {
    return undefined;
  }
  return AppError(
    HTTP_STATUS.CONFLICT,
    "A template with this name already exists.",
    { code: "TEMPLATE_NAME_NOT_UNIQUE" },
  );
};

const MAX_CUSTOM_FIELDS = 15;
const CUSTOM_KEY_PATTERN = new RegExp(`^${CUSTOM_FIELD_PREFIX}[a-z0-9_]{1,60}$`);

/** Template-specific fields: valid keys, unique names, a sane count. */
const checkCustomFields = (
  catalog: FieldCatalogEntry[],
  custom: TemplateFieldInput[],
) => {
  if (custom.length > MAX_CUSTOM_FIELDS) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      `A template can have at most ${MAX_CUSTOM_FIELDS} template-specific fields.`,
      { code: "TEMPLATE_CUSTOM_FIELD_LIMIT" },
    );
  }
  const badKeys = custom.filter((field) => !CUSTOM_KEY_PATTERN.test(field.key));
  if (badKeys.length) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Some template-specific field keys are invalid.",
      {
        code: "TEMPLATE_CUSTOM_FIELD_KEY",
        details: { fields: badKeys.map((field) => field.key) },
      },
    );
  }
  const labels = new Set(catalog.map((entry) => entry.label.toLowerCase()));
  custom.forEach((field) => {
    const label = field.custom?.label.trim().toLowerCase() ?? "";
    if (labels.has(label)) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        `A field named "${field.custom?.label}" already exists. Use another name.`,
        { code: "TEMPLATE_CUSTOM_FIELD_NAME" },
      );
    }
    labels.add(label);
  });
};

/**
 * Checks fields against the catalogue, always keeps the default fields,
 * and never lets customer-identifying fields go to suppliers.
 * Fields with a custom definition belong to this template only.
 */
const normalizeFields = (
  catalog: FieldCatalogEntry[],
  fields: TemplateFieldInput[],
): TemplateFieldInput[] => {
  const byKey = new Map(catalog.map((entry) => [entry.key, entry]));
  const unknown = fields.filter(
    (field) => !field.custom && !byKey.has(field.key),
  );
  if (unknown.length) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Some fields are not in the field catalogue.",
      {
        code: "TEMPLATE_FIELD_UNKNOWN",
        details: { fields: unknown.map((field) => field.key) },
      },
    );
  }
  const chosen = new Map<string, TemplateFieldInput>();
  fields.forEach((field) => {
    if (chosen.has(field.key)) return;
    // A catalogue key never carries a custom definition.
    chosen.set(
      field.key,
      byKey.has(field.key) ? { ...field, custom: undefined } : field,
    );
  });
  checkCustomFields(
    catalog,
    [...chosen.values()].filter((field) => field.custom),
  );
  const missingDefaults = catalog
    .filter((entry) => entry.isDefault && !chosen.has(entry.key))
    .map(
      (entry): TemplateFieldInput => ({
        key: entry.key,
        required: FIELD_REQUIRED_MODES.NO,
        showToSupplier: entry.supplierShareable,
      }),
    );
  return [...missingDefaults, ...chosen.values()].map((field) => ({
    ...field,
    showToSupplier: Boolean(
      field.showToSupplier &&
        (field.custom || byKey.get(field.key)?.supplierShareable),
    ),
  }));
};

export const getFieldCatalog = (level: FieldLevel = FIELD_LEVELS.LINE) =>
  listFieldCatalog(level);

export const listLineItemTemplates = (includeInactive = false) =>
  listTemplates(includeInactive);

export const getLineItemTemplate = async (
  templateId: number,
): Promise<LineItemTemplate> => {
  const template = await findTemplateById(templateId);
  if (!template) throw templateNotFound();
  return template;
};

export const createLineItemTemplate = async (
  input: TemplateInput,
  user: AuthUser,
): Promise<LineItemTemplate> => {
  const fields = normalizeFields(listFieldCatalog(), input.fields);
  try {
    return await insertTemplate({ ...input, fields }, user.sub);
  } catch (error) {
    throw uniqueNameConflict(error) ?? error;
  }
};

export const saveLineItemTemplate = async (
  templateId: number,
  input: TemplateInput,
  user: AuthUser,
): Promise<LineItemTemplate> => {
  const current = await getLineItemTemplate(templateId);
  if (current.isDefault) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "The Default template cannot be edited.",
      { code: "TEMPLATE_DEFAULT_LOCKED" },
    );
  }
  if (current.isPrimary && input.status !== TEMPLATE_STATUSES.ACTIVE) {
    throw primaryCannotDeactivate();
  }
  const fields = normalizeFields(listFieldCatalog(), input.fields);
  try {
    const updated = await updateTemplate(
      templateId,
      { ...input, fields },
      user.sub,
    );
    if (!updated) throw templateNotFound();
    return updated;
  } catch (error) {
    throw uniqueNameConflict(error) ?? error;
  }
};

/** Templates are deactivated, not deleted: RFQs keep their own copy of the fields. */
export const deactivateLineItemTemplate = async (
  templateId: number,
  user: AuthUser,
): Promise<void> => {
  const current = await getLineItemTemplate(templateId);
  if (current.isDefault) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "The Default template cannot be deactivated.",
      { code: "TEMPLATE_DEFAULT_LOCKED" },
    );
  }
  if (current.isPrimary) throw primaryCannotDeactivate();
  await setTemplateStatus(templateId, TEMPLATE_STATUSES.INACTIVE, user.sub);
};

/**
 * There is always exactly one primary template. Turning primary off hands it
 * back to Default; Default itself can only lose it to another template.
 */
export const setLineItemTemplatePrimary = async (
  templateId: number,
  isPrimary: boolean,
  user: AuthUser,
): Promise<LineItemTemplate> => {
  const current = await getLineItemTemplate(templateId);
  if (isPrimary) {
    if (current.status !== TEMPLATE_STATUSES.ACTIVE) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        "Only an active template can be primary.",
        { code: "TEMPLATE_INACTIVE" },
      );
    }
    await setTemplatePrimary(templateId, true, user.sub);
  } else if (current.isPrimary) {
    if (current.isDefault) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        "There must be a primary template. Make another template primary instead.",
        { code: "TEMPLATE_PRIMARY_REQUIRED" },
      );
    }
    const fallback = await requireDefaultTemplate();
    await setTemplatePrimary(fallback.id, true, user.sub);
  }
  return getLineItemTemplate(templateId);
};

export const requireActiveTemplate = async (
  templateId: number,
): Promise<LineItemTemplate> => {
  const template = await getLineItemTemplate(templateId);
  if (template.status !== TEMPLATE_STATUSES.ACTIVE) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "This template is inactive.", {
      code: "TEMPLATE_INACTIVE",
    });
  }
  return template;
};

export const requireDefaultTemplate = async (): Promise<LineItemTemplate> => {
  const template = await findDefaultTemplate();
  if (!template) {
    throw AppError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "The Default template is missing. Run db:migrate.",
      { code: "TEMPLATE_DEFAULT_MISSING" },
    );
  }
  return template;
};

type RequiredCheckLine = {
  customerItemNumber: string;
  description: string;
  productName: string;
  technicalSpecification: string;
  quantity: string;
  unitOfMeasure: string;
  currency: string;
  manufacturer: string;
  partNumber: string;
  manufacturers?: { name: string; partNumber: string }[];
  extraFields?: LineExtraFields;
};

const defaultFieldFilled: Record<string, (line: RequiredCheckLine) => boolean> = {
  line_no: (line) => Boolean(line.customerItemNumber.trim()),
  short_description: (line) => Boolean(line.description.trim()),
  product_name: (line) => Boolean(line.productName.trim()),
  technical_specification: (line) => Boolean(line.technicalSpecification.trim()),
  quantity: (line) => Boolean(line.quantity.trim()),
  uom: (line) => Boolean(line.unitOfMeasure.trim()),
  currency: (line) => Boolean(line.currency.trim()),
  manufacturers: (line) =>
    Boolean(line.manufacturer.trim() || line.partNumber.trim()) ||
    (line.manufacturers ?? []).some(
      (option) => option.name.trim() || option.partNumber.trim(),
    ),
};

/** Labels of required template fields that are empty on this line. */
export const missingRequiredFields = (
  line: RequiredCheckLine,
  fields: TemplateField[],
): string[] => {
  const extra = line.extraFields ?? {};
  const scope = typeof extra.item_scope === "string" ? extra.item_scope : "";
  return fields
    .filter((field) => requiredFor(field, scope))
    .filter((field) => {
      const check = defaultFieldFilled[field.key];
      return check ? !check(line) : !isFilled(extra[field.key]);
    })
    .map((field) => field.label);
};

/** Fields an RFQ extracts with: its frozen copy, else the live Default template. */
export const fieldsForRfq = async (rfq: {
  templateFields: TemplateField[];
}): Promise<TemplateField[]> =>
  rfq.templateFields.length
    ? rfq.templateFields
    : (await requireDefaultTemplate()).fields;
