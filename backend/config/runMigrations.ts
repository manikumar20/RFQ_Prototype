import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closeDatabase, getPool } from "../src/db/_shared/client.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, "migrations");

const MIGRATION_LOCK_KEY = 873520011;

const checksumOf = (sql: string) =>
  createHash("sha256").update(sql, "utf8").digest("hex");

export const ensureTrackingTable = async () => {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       TEXT PRIMARY KEY,
      checksum   TEXT,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    ALTER TABLE schema_migrations
      ADD COLUMN IF NOT EXISTS checksum TEXT
  `);
};

/** Sort releases/vX.Y.sql by semver. */
const compareReleaseNames = (a: string, b: string) => {
  const parse = (name: string) => {
    const match = name.match(/^releases\/v(\d+)\.(\d+)/i);
    if (!match) return [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER];
    return [Number(match[1]), Number(match[2])];
  };
  const [aMajor, aMinor] = parse(a);
  const [bMajor, bMinor] = parse(b);
  if (aMajor !== bMajor) return aMajor - bMajor;
  if (aMinor !== bMinor) return aMinor - bMinor;
  return a.localeCompare(b);
};

/** Collect release .sql paths under migrations/releases/ (posix relative names). */
const listMigrationFiles = async () => {
  const releasesDir = path.join(MIGRATIONS_DIR, "releases");
  let entries;
  try {
    entries = await fs.readdir(releasesDir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }

  const files: string[] = [];
  for (const entry of entries) {
    if (
      !entry.isFile() ||
      !entry.name.endsWith(".sql") ||
      entry.name.startsWith(".")
    ) {
      continue;
    }
    files.push(`releases/${entry.name}`);
  }

  return files.sort(compareReleaseNames);
};

/** @returns name → checksum */
const getApplied = async () => {
  const { rows } = await getPool().query<{
    name: string;
    checksum: string | null;
  }>(`SELECT name, checksum FROM schema_migrations`);
  return new Map(rows.map((row) => [row.name, row.checksum ?? null]));
};

const applyOne = async (name: string, sql: string, checksum: string) => {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query(
      `
      INSERT INTO schema_migrations (name, checksum, applied_at)
      VALUES ($1, $2, NOW())
      ON CONFLICT (name) DO UPDATE
        SET checksum   = EXCLUDED.checksum,
            applied_at = EXCLUDED.applied_at
      `,
      [name, checksum],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    (err as { migration?: string }).migration = name;
    throw err;
  } finally {
    client.release();
  }
};

/**
 * Apply release migrations that are new or whose file content changed.
 * Same-release edits to releases/vX.Y.sql re-run automatically (idempotent SQL).
 */
export const runMigrations = async ({ silent = false } = {}) => {
  const pool = getPool();
  await ensureTrackingTable();
  await pool.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
  try {
    const applied = await getApplied();
    const files = await listMigrationFiles();
    const appliedNow: string[] = [];

    for (const name of files) {
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, name), "utf8");
      const checksum = checksumOf(sql);
      const prev = applied.get(name);

      if (prev === checksum) continue;

      const isRerun = applied.has(name);
      if (!silent) {
        console.log(
          isRerun
            ? `  → re-applying ${name} (file changed)`
            : `  → applying ${name}`,
        );
      }
      await applyOne(name, sql, checksum);
      if (!silent) console.log(`  ✓ ${name}`);
      appliedNow.push(name);
    }

    if (appliedNow.length === 0 && !silent) {
      console.log("• no migrations to apply");
    }
    return { applied: appliedNow };
  } finally {
    await pool.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]);
  }
};

export const markAllApplied = async ({ silent = false } = {}) => {
  await ensureTrackingTable();
  const files = await listMigrationFiles();
  for (const name of files) {
    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, name), "utf8");
    const checksum = checksumOf(sql);
    await getPool().query(
      `
      INSERT INTO schema_migrations (name, checksum, applied_at)
      VALUES ($1, $2, NOW())
      ON CONFLICT (name) DO UPDATE
        SET checksum   = EXCLUDED.checksum,
            applied_at = EXCLUDED.applied_at
      `,
      [name, checksum],
    );
  }
  if (!silent) {
    console.log(
      `✓ baselined schema_migrations (${files.length} migration${files.length === 1 ? "" : "s"} known)`,
    );
  }
};

const isCli =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isCli) {
  runMigrations()
    .then(async () => {
      await closeDatabase();
    })
    .catch((err: Error & { migration?: string }) => {
      console.error(
        `✗ migration failed${err.migration ? ` (${err.migration})` : ""}:`,
        err.message,
      );
      process.exit(1);
    });
}
