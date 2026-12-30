/** Postgres SQLSTATE codes the services map to 409 responses. */
export const PG_ERROR_CODES = {
  UNIQUE_VIOLATION: "23505",
  FOREIGN_KEY_VIOLATION: "23503",
  CHECK_VIOLATION: "23514",
} as const;

const IN_USE_CODES: string[] = [
  PG_ERROR_CODES.FOREIGN_KEY_VIOLATION,
  // Postgres 18 reports ON DELETE RESTRICT with its own code.
  "23001",
];

/** The row cannot be deleted because other rows still point to it. */
export const isInUseError = (code: string | undefined): boolean =>
  code !== undefined && IN_USE_CODES.includes(code);
