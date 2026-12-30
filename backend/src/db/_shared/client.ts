import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { env } from "../../config/env.js";

const { Pool, types } = pg;

// Keep DATE columns as "YYYY-MM-DD". The driver's default (local midnight) turns
// into the previous day once converted to UTC, e.g. in India.
types.setTypeParser(types.builtins.DATE, (value) => value);

let pool: pg.Pool | null = null;

export type DatabasePool = pg.Pool;

type Transaction = {
  client: pg.PoolClient;
  open: boolean;
  /** Settles when the newest query does. */
  lastQuery: Promise<unknown>;
};

/** One connection runs one query at a time, so parallel ones wait in line. */
const queryInOrder = (transaction: Transaction, args: unknown[]) => {
  const { client } = transaction;
  const run = () =>
    (client.query as (...params: unknown[]) => Promise<unknown>).apply(
      client,
      args,
    );
  const result = transaction.lastQuery.then(run);
  transaction.lastQuery = result.catch(() => undefined);
  return result;
};

const currentTransaction = new AsyncLocalStorage<Transaction>();

export const getPool = (): pg.Pool => {
  if (!pool) {
    const created = new Pool({
      connectionString: env.databaseUrl,
    });
    // Neon drops idle connections; without a listener that would crash the process.
    created.on("error", (error) => {
      console.error("Idle database connection error:", error.message);
    });
    // Queries made inside withTransaction() run on that transaction's connection,
    // so the db modules can be combined without passing a client around.
    const poolQuery = created.query.bind(created) as (...args: unknown[]) => unknown;
    created.query = ((...args: unknown[]) => {
      const transaction = currentTransaction.getStore();
      return transaction?.open
        ? queryInOrder(transaction, args)
        : poolQuery(...args);
    }) as pg.Pool["query"];
    pool = created;
  }

  return pool;
};

/**
 * Runs `work` in one transaction: every getPool().query() inside it commits or
 * rolls back together. A nested call is a savepoint: if it fails and the caller
 * handles the error, only the nested part is undone. Do not start background
 * work inside it; start that after it returns.
 */
export const withTransaction = async <T>(work: () => Promise<T>): Promise<T> => {
  const outer = currentTransaction.getStore();
  if (outer?.open) {
    await queryInOrder(outer, ["SAVEPOINT nested"]);
    try {
      const result = await work();
      await queryInOrder(outer, ["RELEASE SAVEPOINT nested"]);
      return result;
    } catch (error) {
      await queryInOrder(outer, ["ROLLBACK TO SAVEPOINT nested"]);
      throw error;
    }
  }
  const client = await getPool().connect();
  const transaction: Transaction = {
    client,
    open: true,
    lastQuery: Promise.resolve(),
  };
  try {
    await client.query("BEGIN");
    const result = await currentTransaction.run(transaction, work);
    transaction.open = false;
    await transaction.lastQuery;
    // PostgreSQL answers COMMIT with ROLLBACK when an earlier error was ignored.
    const { command } = await client.query("COMMIT");
    if (command !== "COMMIT") throw new Error("The transaction was rolled back.");
    return result;
  } catch (error) {
    transaction.open = false;
    await transaction.lastQuery;
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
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
