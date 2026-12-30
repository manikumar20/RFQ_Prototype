import { getPool, withTransaction } from "../_shared/index.js";
import {
  decryptToken,
  encryptToken,
  isEncryptedToken,
  requireTokenKey,
} from "../../utils/crypto/tokenCipher.js";

/** Every place an OAuth token is stored. */
const TOKEN_TABLES = [
  { table: "user_microsoft_accounts", idColumn: "user_id" },
  { table: "rfq_intake_mailbox", idColumn: "id" },
] as const;

type TokenTable = (typeof TOKEN_TABLES)[number]["table"];
type TokenColumn = "access_token" | "refresh_token";

const TOKEN_COLUMNS: TokenColumn[] = ["access_token", "refresh_token"];

const contextOf = (table: TokenTable, id: number, column: TokenColumn) =>
  `${table}:${id}:${column}`;

export const sealToken = (
  table: TokenTable,
  id: number,
  column: TokenColumn,
  plain: string,
) => encryptToken(plain, contextOf(table, id, column));

/**
 * A token that cannot be decrypted reads as empty, so the existing "reconnect"
 * path handles it and one bad row does not stop the others.
 */
export const openToken = (
  table: TokenTable,
  id: number,
  column: TokenColumn,
  stored: string,
) => {
  try {
    return decryptToken(stored, contextOf(table, id, column));
  } catch (error) {
    console.error(
      `Unable to decrypt ${table}.${column} for row ${id}: ${(error as Error).message}`,
    );
    return "";
  }
};

/**
 * Encrypts tokens saved before encryption existed; safe to run on every start.
 * Runs in Node because SQL migrations cannot see the key. Fails when the key is
 * missing, so tokens are never left or written in plain text.
 */
export const encryptStoredTokens = async (): Promise<number> => {
  requireTokenKey();
  return withTransaction(async () => {
    let encrypted = 0;
    for (const { table, idColumn } of TOKEN_TABLES) {
      const { rows } = await getPool().query<
        { id: number } & Record<TokenColumn, string>
      >(
        `SELECT ${idColumn} AS id, access_token, refresh_token FROM ${table} FOR UPDATE`,
      );
      for (const row of rows) {
        for (const column of TOKEN_COLUMNS) {
          const stored = row[column];
          if (!stored || isEncryptedToken(stored)) continue;
          await getPool().query(
            `UPDATE ${table} SET ${column} = $2 WHERE ${idColumn} = $1`,
            [row.id, sealToken(table, Number(row.id), column, stored)],
          );
          encrypted += 1;
        }
      }
    }
    return encrypted;
  });
};
