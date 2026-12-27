import type {
  CustomMatchRole,
  FieldDataType,
  FieldLevel,
  FieldRequiredMode,
  ItemScope,
} from "@/types/templates";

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

/** NO: optional. ALWAYS: must be filled. SPARES: must be filled on PART / PARTIAL lines. */
export const FIELD_REQUIRED_MODES = {
  NO: "NO",
  ALWAYS: "ALWAYS",
  SPARES: "SPARES",
} as const satisfies Record<string, FieldRequiredMode>;

/** How matching uses a template-specific field's value. */
export const CUSTOM_MATCH_ROLES = {
  NONE: "NONE",
  CATEGORY: "CATEGORY",
  MAKER: "MAKER",
  PARENT_OEM: "PARENT_OEM",
  DESCRIPTIVE: "DESCRIPTIVE",
} as const satisfies Record<string, CustomMatchRole>;

export const ITEM_SCOPE = {
  FULL: "FULL",
  PARTIAL: "PARTIAL",
  PART: "PART",
} as const satisfies Record<string, ItemScope>;

/** Catalogue level: LINE for template fields, RFQ for header fields. */
export const FIELD_LEVELS = {
  LINE: "LINE",
  RFQ: "RFQ",
} as const satisfies Record<string, FieldLevel>;

export const CUSTOM_FIELD_KEY_MAX_LENGTH = 50;
export const CUSTOM_FIELD_LABEL_MAX_LENGTH = 80;
export const CUSTOM_FIELD_DESCRIPTION_MAX_LENGTH = 500;

/** Wait before retrying a field suggestion that got no response. */
export const FIELD_SUGGESTION_RETRY_DELAY_MS = 2_000;
