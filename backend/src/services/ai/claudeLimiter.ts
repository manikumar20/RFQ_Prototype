import { env } from "../../config/env.js";

/**
 * Server-wide cap on simultaneous Claude requests, so a 10-file group upload
 * (3 chunks per file) does not fire 30 calls at once and hit rate limits.
 * A finished call hands its slot straight to the next waiter.
 */
let running = 0;
const waiting: (() => void)[] = [];

const acquire = (): Promise<void> => {
  if (running < env.claudeMaxConcurrency) {
    running += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waiting.push(resolve));
};

const release = () => {
  const next = waiting.shift();
  if (next) next();
  else running -= 1;
};

export const withClaudeSlot = async <T>(run: () => Promise<T>): Promise<T> => {
  await acquire();
  try {
    return await run();
  } finally {
    release();
  }
};

/** Retries for 429 / 5xx responses, with the SDK's exponential back-off. */
export const CLAUDE_MAX_RETRIES = 4;

/** Request timeout for the shorter Claude calls (header, email, product picks). */
export const CLAUDE_TIMEOUT_MS = 60_000;
