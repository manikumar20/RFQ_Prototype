import Anthropic from "@anthropic-ai/sdk";
import { AI_MODES, env } from "../../config/env.js";
import { createMockClaude } from "./mockClaude.js";

type ClientOptions = { timeout?: number; maxRetries?: number };

/** The real SDK only when AI_MODE=live; otherwise a local rule-based stand-in. */
export const createClaudeClient = (options: ClientOptions = {}): Anthropic =>
  env.aiMode === AI_MODES.LIVE
    ? new Anthropic({ apiKey: env.anthropicApiKey, ...options })
    : (createMockClaude() as unknown as Anthropic);
