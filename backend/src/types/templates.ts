export type FieldDataType =
  | "TEXT"
  | "NUMBER"
  | "DATE"
  | "CODE"
  | "ENUM"
  | "LIST"
  | "KEY_VALUE"
  | "MANUFACTURER_LIST";

export const FIELD_DATA_TYPES = {
  TEXT: "TEXT",
  NUMBER: "NUMBER",
  DATE: "DATE",
  CODE: "CODE",
  ENUM: "ENUM",
  LIST: "LIST",
  KEY_VALUE: "KEY_VALUE",
  MANUFACTURER_LIST: "MANUFACTURER_LIST",
} as const satisfies Record<string, FieldDataType>;

/** NO: optional. ALWAYS: must be filled. SPARES: must be filled when item_scope is PART or PARTIAL. */
export type FieldRequiredMode = "NO" | "ALWAYS" | "SPARES";

export const FIELD_REQUIRED_MODES = {
  NO: "NO",
  ALWAYS: "ALWAYS",
  SPARES: "SPARES",
} as const satisfies Record<string, FieldRequiredMode>;

export type TemplateStatus = "ACTIVE" | "INACTIVE";

export const TEMPLATE_STATUSES = {
  ACTIVE: "ACTIVE",
  INACTIVE: "INACTIVE",
} as const satisfies Record<string, TemplateStatus>;

export type ItemScope = "FULL" | "PARTIAL" | "PART";

export const ITEM_SCOPE = {
  FULL: "FULL",
  PARTIAL: "PARTIAL",
  PART: "PART",
} as const satisfies Record<string, ItemScope>;

export const ITEM_SCOPES = [
  ITEM_SCOPE.FULL,
  ITEM_SCOPE.PARTIAL,
  ITEM_SCOPE.PART,
] as const;

/**
 * How matching uses a field's value. Catalogue fields have fixed roles;
 * template-specific fields pick one of these.
 */
export type CustomMatchRole =
  | "NONE"
  | "CATEGORY"
  | "MAKER"
  | "PARENT_OEM"
  | "DESCRIPTIVE";

export const FIELD_MATCH_ROLES = {
  NONE: "NONE",
  /** Looked up in supplier categories (like Material Class). */
  CATEGORY: "CATEGORY",
  /** A maker name: suppliers that sell that maker. */
  MAKER: "MAKER",
  /** Parent equipment maker: its spares channel, on spare-part lines only. */
  PARENT_OEM: "PARENT_OEM",
  /** Extra detail the AI product picker sees. */
  DESCRIPTIVE: "DESCRIPTIVE",
} as const satisfies Record<string, CustomMatchRole>;

/** Data types a template-specific field can use. */
export const CUSTOM_FIELD_DATA_TYPES = [
  FIELD_DATA_TYPES.TEXT,
  FIELD_DATA_TYPES.NUMBER,
  FIELD_DATA_TYPES.DATE,
  FIELD_DATA_TYPES.LIST,
  FIELD_DATA_TYPES.KEY_VALUE,
] as const;

/** Template-specific field keys always start with this. */
export const CUSTOM_FIELD_PREFIX = "custom_";

export const CUSTOM_FIELD_LIMITS = {
  LABEL_MAX_CHARS: 80,
  DESCRIPTION_MAX_CHARS: 500,
} as const;

export type CustomFieldDefinition = {
  label: string;
  dataType: FieldDataType;
  description: string;
  matchRole: CustomMatchRole;
};

export type FieldCatalogEntry = {
  key: string;
  label: string;
  dataType: FieldDataType;
  isDefault: boolean;
  matchRole: string;
  description: string;
  supplierShareable: boolean;
  sortOrder: number;
  /** How product or supplier matching uses the value, when it does. */
  matchingUse?: string;
};

/** A catalogue field as configured on a template (also the RFQ snapshot shape). */
export type TemplateField = FieldCatalogEntry & {
  required: FieldRequiredMode;
  showToSupplier: boolean;
  /** True for a field that belongs to this template only (not in the catalogue). */
  isCustom?: boolean;
};

export type LineItemTemplate = {
  id: number;
  name: string;
  description: string;
  isDefault: boolean;
  /** At most one template is primary; it is listed first everywhere. */
  isPrimary: boolean;
  status: TemplateStatus;
  fields: TemplateField[];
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

/** Values of optional template fields on a line item, keyed by catalogue key. */
export type KeyValuePair = { name: string; value: string };
export type ExtraFieldValue = string | string[] | KeyValuePair[];
export type LineExtraFields = Record<string, ExtraFieldValue>;
