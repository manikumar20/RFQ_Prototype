import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../../config/env.js";
import { AppError, HTTP_STATUS } from "../errors/index.js";

/**
 * AES-256-GCM for OAuth tokens at rest. Stored form:
 *   enc:v1:<iv>:<auth tag>:<ciphertext>   (base64url parts)
 * The context (table, row, column) is authenticated, so a value copied to
 * another row or column does not decrypt.
 */

const PREFIX = "enc:v1:";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export const isEncryptedToken = (value: string) => value.startsWith(PREFIX);

const tokenKey = (): Buffer => {
  const key = Buffer.from(env.tokenEncryptionKey, "base64");
  if (key.length !== KEY_BYTES) {
    throw AppError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      `TOKEN_ENCRYPTION_KEY must be set to ${KEY_BYTES} random bytes in base64. Create one with: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`,
      { code: "TOKEN_ENCRYPTION_KEY_INVALID" },
    );
  }
  return key;
};

/** Throws when the key is missing or malformed. */
export const requireTokenKey = () => {
  tokenKey();
};

/** Empty stays empty: the database uses '' for "no token". */
export const encryptToken = (plain: string, context: string): string => {
  if (!plain) return "";
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", tokenKey(), iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return (
    PREFIX +
    [iv, cipher.getAuthTag(), data]
      .map((part) => part.toString("base64url"))
      .join(":")
  );
};

export const decryptToken = (stored: string, context: string): string => {
  if (!stored) return "";
  if (!isEncryptedToken(stored)) {
    throw new Error("Stored token is not encrypted.");
  }
  const [iv, tag, data] = stored
    .slice(PREFIX.length)
    .split(":")
    .map((part) => Buffer.from(part, "base64url"));
  if (iv?.length !== IV_BYTES || tag?.length !== TAG_BYTES || !data) {
    throw new Error("Stored token is malformed.");
  }
  const decipher = createDecipheriv("aes-256-gcm", tokenKey(), iv);
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
};
