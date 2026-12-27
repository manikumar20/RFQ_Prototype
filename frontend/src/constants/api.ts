export const HTTP_STATUS = {
  NO_CONTENT: 204,
  UNAUTHORIZED: 401,
} as const;

/** `error.code` values the UI handles specially. */
export const API_ERROR_CODES = {
  REQUIRED_FIELDS_MISSING: "REQUIRED_FIELDS_MISSING",
  TEMPLATE_CHANGE_NEEDS_REEXTRACT: "TEMPLATE_CHANGE_NEEDS_REEXTRACT",
} as const;
