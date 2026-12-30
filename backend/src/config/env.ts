import { config as loadDotenv } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const envFile = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../config/.env",
);

// Hosts inject variables directly and have no .env file; those win over the file.
if (fs.existsSync(envFile)) loadDotenv({ path: envFile });

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const ENV_DEFAULTS = {
  ANTHROPIC_MODEL: "claude-sonnet-5-6",
  /** Header, email and field-suggestion reads use the faster model. */
  FAST_MODEL: "claude-haiku-5-5",
  MAIL_POLL_MS: 120000,
  // Every 15 minutes; "Check now" in the Incoming RFQs mailbox popup reads it immediately.
  RFQ_INTAKE_POLL_MS: 900000,
  RFQ_INTAKE_LOOKBACK_HOURS: 24,
  CLAUDE_MAX_CONCURRENCY: 4,
  FE_ORIGIN: "http://localhost:5173",
} as const;

const optional = (name: string, fallback = "") =>
  (process.env[name] ?? fallback).trim();

const parseOrigins = (value: string) =>
  value
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);

export const AI_MODES = { MOCK: "mock", LIVE: "live" } as const;

const aiMode =
  optional("AI_MODE", AI_MODES.MOCK).toLowerCase() === AI_MODES.LIVE
    ? AI_MODES.LIVE
    : AI_MODES.MOCK;

/** Simulated unless MAIL_MODE=live. Live sends real email from the connected mailbox. */
const mailMode = optional("MAIL_MODE", "mock").toLowerCase() === "live" ? "live" : "mock";

/** Simulated services take any credential, so the real ones are not read. */
const TEST_MODE_CREDENTIAL = "test-mode";
const mailCredential = (name: string) =>
  mailMode === "live" ? optional(name) : TEST_MODE_CREDENTIAL;

export const env = {
  aiMode,
  mailMode: mailMode as "mock" | "live",
  nodeEnv: required("NODE_ENV"),
  port: Number(required("PORT")),
  corsOrigins: parseOrigins(required("CORS_ORIGIN")),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  jwtExpiresIn: required("JWT_EXPIRES_IN"),
  /** 32 random bytes in base64; the server does not start without it. */
  tokenEncryptionKey: optional("TOKEN_ENCRYPTION_KEY"),
  isProduction: required("NODE_ENV") === "production",
  anthropicApiKey:
    aiMode === AI_MODES.LIVE
      ? optional("ANTHROPIC_API_KEY")
      : TEST_MODE_CREDENTIAL,
  anthropicModel: optional("ANTHROPIC_MODEL", ENV_DEFAULTS.ANTHROPIC_MODEL),
  microsoftClientId: mailCredential("MICROSOFT_CLIENT_ID"),
  microsoftClientSecret: mailCredential("MICROSOFT_CLIENT_SECRET"),
  microsoftTenantId: optional("MICROSOFT_TENANT_ID") || "common",
  microsoftRedirectUri: optional("MICROSOFT_REDIRECT_URI"),
  mailPollMs:
    Number(optional("MAIL_POLL_MS", String(ENV_DEFAULTS.MAIL_POLL_MS))) ||
    ENV_DEFAULTS.MAIL_POLL_MS,
  // Common RFQ mailbox: new invitation emails become RFQs automatically.
  rfqIntakePollMs:
    Number(
      optional("RFQ_INTAKE_POLL_MS", String(ENV_DEFAULTS.RFQ_INTAKE_POLL_MS)),
    ) || ENV_DEFAULTS.RFQ_INTAKE_POLL_MS,
  rfqIntakeLookbackHours:
    Number(
      optional(
        "RFQ_INTAKE_LOOKBACK_HOURS",
        String(ENV_DEFAULTS.RFQ_INTAKE_LOOKBACK_HOURS),
      ),
    ) || ENV_DEFAULTS.RFQ_INTAKE_LOOKBACK_HOURS,
  googleClientId: mailCredential("GOOGLE_CLIENT_ID"),
  googleClientSecret: mailCredential("GOOGLE_CLIENT_SECRET"),
  googleRedirectUri: optional("GOOGLE_REDIRECT_URI"),
  headerExtractionModel: optional(
    "HEADER_EXTRACTION_MODEL",
    ENV_DEFAULTS.FAST_MODEL,
  ),
  fieldSuggestionModel: optional(
    "FIELD_SUGGESTION_MODEL",
    ENV_DEFAULTS.FAST_MODEL,
  ),
  claudeMaxConcurrency: Math.max(
    1,
    Number(
      optional(
        "CLAUDE_MAX_CONCURRENCY",
        String(ENV_DEFAULTS.CLAUDE_MAX_CONCURRENCY),
      ),
    ) || ENV_DEFAULTS.CLAUDE_MAX_CONCURRENCY,
  ),
  /** Folder for uploaded files; empty means backend/uploads/rfqs. */
  uploadDir: optional("UPLOAD_DIR"),
  resumeExtractionsOnStart:
    optional("RESUME_EXTRACTIONS_ON_START", "true").toLowerCase() !== "false",
} as const;

/** A connection made in the other mail mode does not count as connected. */
export const tokenFitsMailMode = (accessToken: string) =>
  accessToken.startsWith("mock-") === (env.mailMode === "mock");

export const microsoftRedirectUri = () =>
  env.microsoftRedirectUri ||
  `http://localhost:${env.port}/api/auth/microsoft/callback`;

export const microsoftConfigured = () =>
  Boolean(env.microsoftClientId && env.microsoftClientSecret);

export const googleRedirectUri = () =>
  env.googleRedirectUri ||
  `http://localhost:${env.port}/api/auth/google/callback`;

export const googleConfigured = () =>
  Boolean(env.googleClientId && env.googleClientSecret);

export const feOrigin = () => env.corsOrigins[0] || ENV_DEFAULTS.FE_ORIGIN;
