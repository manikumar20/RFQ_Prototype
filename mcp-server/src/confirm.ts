import { randomBytes } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { log } from "./api.js";

/**
 * Nothing is changed until the user agrees. Clients that can show a prompt ask
 * the user directly. Others get a one-time code that works only for the same
 * tool with the same values.
 */

const CODE_TTL_MS = 10 * 60_000;
const PROMPT_TIMEOUT_MS = 5 * 60_000;

type Pending = { request: string; expiresAt: number };
const pending = new Map<string, Pending>();

type Outcome = { approved: true } | { approved: false; message: string };

const useCode = (code: string, request: string): Outcome => {
  const entry = pending.get(code);
  pending.delete(code);
  if (!entry || entry.expiresAt < Date.now()) {
    return {
      approved: false,
      message:
        "NOT DONE. This confirmation code is unknown, used or expired. Call the tool again without a code to get a new one.",
    };
  }
  if (entry.request !== request) {
    return {
      approved: false,
      message:
        "NOT DONE. The values differ from what was confirmed. Call the tool again without a code and ask the user again.",
    };
  }
  return { approved: true };
};

const issueCode = (request: string, summary: string): Outcome => {
  const now = Date.now();
  for (const [code, entry] of pending) if (entry.expiresAt < now) pending.delete(code);
  const code = randomBytes(4).toString("hex");
  pending.set(code, { request, expiresAt: now + CODE_TTL_MS });
  return {
    approved: false,
    message: `NOT DONE YET. The user must confirm this first:\n\n${summary}\n\nShow this to the user and wait for a clear yes. Only then call the same tool with the same values and confirmation_code "${code}".`,
  };
};

export const confirmAction = async (
  server: McpServer,
  tool: string,
  args: Record<string, unknown>,
  summary: string,
  code: string | undefined,
): Promise<Outcome> => {
  const request = JSON.stringify([tool, args]);
  if (code) return useCode(code, request);
  if (server.server.getClientCapabilities()?.elicitation) {
    try {
      const answer = await server.server.elicitInput(
        {
          message: summary,
          requestedSchema: {
            type: "object",
            properties: {
              confirm: { type: "boolean", title: "Yes, do this", default: false },
            },
            required: ["confirm"],
          },
        },
        { timeout: PROMPT_TIMEOUT_MS },
      );
      if (answer.action === "accept" && answer.content?.confirm === true) {
        return { approved: true };
      }
      if (answer.action !== "cancel") {
        return { approved: false, message: "NOT DONE. The user said no." };
      }
    } catch (error) {
      log(`Prompt not available: ${error instanceof Error ? error.message : error}`);
    }
  }
  return issueCode(request, summary);
};
