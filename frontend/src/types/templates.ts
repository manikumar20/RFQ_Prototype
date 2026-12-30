import { ITEM_SCOPE } from "@/constants/templates";

export type FieldDataType =
  | "TEXT"
  | "NUMBER"
  | "DATE"
  | "CODE"
  | "ENUM"
  | "LIST"
  | "KEY_VALUE"
  | "MANUFACTURER_LIST";

/** NO: optional. ALWAYS: must be filled. SPARES: must be filled on PART / PARTIAL lines. */
export type FieldRequiredMode = "NO" | "ALWAYS" | "SPARES";

export type TemplateStatus = "ACTIVE" | "INACTIVE";

export type ItemScope = "FULL" | "PARTIAL" | "PART";

export const ITEM_SCOPES = [
  ITEM_SCOPE.FULL,
  ITEM_SCOPE.PARTIAL,
  ITEM_SCOPE.PART,
] as const satisfies readonly ItemScope[];

export type FieldLevel = "LINE" | "RFQ";

/** A field from the catalogue (level LINE for templates, RFQ for header fields). */
export type FieldCatalogEntry = {
  key: string;
  label: string;
  dataType: FieldDataType;
  /** Default fields are in every template and cannot be removed. */
  isDefault: boolean;
  matchRole: string;
  /** Instruction the AI gets for this field. */
  description: string;
  /** False for customer-identifying fields: never sent to suppliers. */
  supplierShareable: boolean;
  sortOrder: number;
  /** How product or supplier matching uses the value, when it does. */
  matchingUse?: string;
};

export type TemplateField = FieldCatalogEntry & {
  required: FieldRequiredMode;
  showToSupplier: boolean;
  /** True for a field that belongs to this template only. */
  isCustom?: boolean;
};

/** How matching uses a template-specific field's value. */
export type CustomMatchRole =
  | "NONE"
  | "CATEGORY"
  | "MAKER"
  | "PARENT_OEM"
  | "DESCRIPTIVE";

export type CustomFieldDataType =
  | "TEXT"
  | "NUMBER"
  | "DATE"
  | "LIST"
  | "KEY_VALUE";

/** Template-specific field keys always start with this. */
export const CUSTOM_FIELD_PREFIX = "custom_";

export type CustomFieldDefinition = {
  label: string;
  dataType: CustomFieldDataType;
  description: string;
  matchRole: CustomMatchRole;
};

export type MatchedFieldSuggestion = {
  key: string;
  label: string;
  printedLabel: string;
  sampleValue: string;
  /** Always-included field: shown as found, never needs ticking. */
  isDefault: boolean;
};

export type NewFieldSuggestion = CustomFieldDefinition & {
  key: string;
  sampleValue: string;
  /** False for customer-internal values (tracking or department codes). */
  showToSupplier: boolean;
};

export type FieldSuggestions = {
  matched: MatchedFieldSuggestion[];
  suggested: NewFieldSuggestion[];
  /** costUsd is null when the model has no known price. */
  usage: { inputTokens: number; outputTokens: number; costUsd: number | null };
};

export type LineItemTemplate = {
  id: number;
  name: string;
  description: string;
  isDefault: boolean;
  /** At most one template is primary; the server lists it first. */
  isPrimary: boolean;
  status: TemplateStatus;
  fields: TemplateField[];
  /** RFQs currently using this template. */
  rfqCount: number;
  createdAt: string;
  updatedAt: string;
};

export type TemplateFieldInput = {
  key: string;
  required: FieldRequiredMode;
  showToSupplier: boolean;
  /** Set only for template-specific fields. */
  custom?: CustomFieldDefinition;
};

export type TemplateInput = {
  name: string;
  description: string;
  status: TemplateStatus;
  fields: TemplateFieldInput[];
};

export type KeyValuePair = { name: string; value: string };
/** TEXT/DATE/CODE/ENUM -> string, LIST -> string[], KEY_VALUE -> KeyValuePair[]. */
export type ExtraFieldValue = string | string[] | KeyValuePair[];
export type LineExtraFields = Record<string, ExtraFieldValue>;
