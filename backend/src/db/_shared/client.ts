import pg from "pg";
import { env } from "../../config/env.js";

const { Pool, types } = pg;

// Keep DATE columns as "YYYY-MM-DD". The driver's default (local midnight) turns
// into the previous day once converted to UTC, e.g. in India.
types.setTypeParser(types.builtins.DATE, (value) => value);

let pool: pg.Pool | null = null;

export type DatabasePool = pg.Pool;

export const getPool = (): pg.Pool => {
  if (!pool) {
    pool = new Pool({
      connectionString: env.databaseUrl,
    });
    // Neon drops idle connections; without a listener that would crash the process.
    pool.on("error", (error) => {
      console.error("Idle database connection error:", error.message);
    });
  }

  return pool;
};

export const checkDatabaseConnection = async (): Promise<boolean> => {
  const client = await getPool().connect();

  try {
    await client.query("SELECT 1");
    return true;
  } finally {
    client.release();
  }
};

export const closeDatabase = async (): Promise<void> => {
  if (pool) {
    await pool.end();
    pool = null;
  }
};
