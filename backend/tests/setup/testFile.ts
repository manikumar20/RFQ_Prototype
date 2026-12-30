import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeEach, inject, vi } from "vitest";
import { TEMPLATE_DATABASE } from "./postgres.js";

/**
 * Each test file gets its own database and upload folder, dummy keys and no
 * network. Values set here win over config/.env, so the real database, keys
 * and mailboxes are never used.
 */

const adminUrl = inject("postgresUrl");
const name = `rfq_${randomUUID().replaceAll("-", "")}_test`;
const databaseUrl = new URL(adminUrl);
databaseUrl.pathname = `/${name}`;

const asAdmin = async (sql: string) => {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
};

await asAdmin(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE_DATABASE}`);
const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "rfq-uploads-"));

Object.assign(process.env, {
  NODE_ENV: "test",
  PORT: "3001",
  CORS_ORIGIN: "http://localhost:5173",
  DATABASE_URL: databaseUrl.toString(),
  JWT_SECRET: "test-jwt-secret",
  JWT_EXPIRES_IN: "1h",
  AI_MODE: "mock",
  MAIL_MODE: "mock",
  ANTHROPIC_API_KEY: "test-key",
  ANTHROPIC_MODEL: "claude-sonnet-5-6",
  HEADER_EXTRACTION_MODEL: "claude-haiku-5-5",
  FIELD_SUGGESTION_MODEL: "claude-haiku-5-5",
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  UPLOAD_DIR: uploadDir,
});

/** The real fetch, only for calling the app under test on localhost. */
export const localFetch = globalThis.fetch;

beforeEach(() => {
  vi.stubGlobal("fetch", (input: unknown) => {
    throw new Error(`Network is blocked in tests: ${String(input)}`);
  });
});

afterAll(async () => {
  const { closeDatabase } = await import("../../src/db/_shared/index.js");
  await closeDatabase();
  await asAdmin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await fs.rm(uploadDir, { recursive: true, force: true });
});
