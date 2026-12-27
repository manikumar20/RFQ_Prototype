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
  ANTHROPIC_MODEL: "claude-sonnet-4-5",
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

/** Mail is always simulated in this prototype, so no email credentials are read. */
const TEST_MODE_CREDENTIAL = "test-mode";

export const env = {
  aiMode,
  nodeEnv: required("NODE_ENV"),
  port: Number(required("PORT")),
  corsOrigins: parseOrigins(required("CORS_ORIGIN")),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  jwtExpiresIn: required("JWT_EXPIRES_IN"),
  isProduction: required("NODE_ENV") === "production",
  anthropicApiKey:
    aiMode === AI_MODES.LIVE
      ? optional("ANTHROPIC_API_KEY")
      : TEST_MODE_CREDENTIAL,
  anthropicModel: optional("ANTHROPIC_MODEL", ENV_DEFAULTS.ANTHROPIC_MODEL),
  microsoftClientId: TEST_MODE_CREDENTIAL,
  microsoftClientSecret: TEST_MODE_CREDENTIAL,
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
  googleClientId: TEST_MODE_CREDENTIAL,
  googleClientSecret: TEST_MODE_CREDENTIAL,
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
  resumeExtractionsOnStart:
    optional("RESUME_EXTRACTIONS_ON_START", "true").toLowerCase() !== "false",
} as const;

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
