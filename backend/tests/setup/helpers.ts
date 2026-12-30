import type { AddressInfo } from "node:net";
import { vi } from "vitest";
import { createApp } from "../../src/app.js";
import { getPool } from "../../src/db/_shared/index.js";
import { signAccessToken } from "../../src/services/auth/jwt.js";
import { USER_ROLES } from "../../src/services/auth/authConstants.js";
import type { AuthUser, UserRole } from "../../src/types/auth.js";
import { localFetch } from "./testFile.js";

export const sql = async <T = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> => (await getPool().query(text, values)).rows as T[];

let counter = 0;

export const makeUser = async (
  role: UserRole = USER_ROLES.SUPER_ADMIN,
): Promise<AuthUser> => {
  counter += 1;
  const email = `user${counter}@test.example`;
  const name = `User ${counter}`;
  const [row] = await sql<{ id: number }>(
    "INSERT INTO auth_users (email, password_hash, name, role) VALUES ($1, 'x', $2, $3) RETURNING id",
    [email, name, role],
  );
  return { sub: Number(row!.id), email, name, role } as AuthUser;
};

export type Reply<T = any> = { status: number; body: T };

/** Calls the real app over HTTP as the given user. */
export const startApi = () => {
  const server = createApp().listen(0);
  const call = async (
    user: AuthUser | null,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Reply> => {
    const { port } = server.address() as AddressInfo;
    const response = await localFetch(`http://127.0.0.1:${port}/api${path}`, {
      method,
      headers: {
        ...(user ? { Authorization: `Bearer ${signAccessToken(user)}` } : {}),
        ...(body === undefined || body instanceof FormData
          ? {}
          : { "content-type": "application/json" }),
      },
      body:
        body === undefined || body instanceof FormData
          ? (body as FormData | undefined)
          : JSON.stringify(body),
    });
    const text = await response.text();
    const isJson = response.headers.get("content-type")?.includes("json");
    return { status: response.status, body: isJson ? JSON.parse(text) : text };
  };
  return { call, close: () => server.close() };
};

/** Waits until no document of the RFQ is being read. */
export const extractionDone = (rfqId: number) =>
  vi.waitFor(
    async () => {
      const [row] = await sql<{ busy: number; status: string }>(
        `SELECT status, (SELECT COUNT(*)::int FROM rfq_documents d
           WHERE d.rfq_id = r.id AND extraction_status IN ('RUNNING', 'PENDING')) AS busy
         FROM rfqs r WHERE id = $1`,
        [rfqId],
      );
      if (!row || row.busy || row.status === "EXTRACTION") {
        throw new Error(`Still reading: ${JSON.stringify(row)}`);
      }
    },
    { timeout: 20_000, interval: 50 },
  );

export type SentRequest = { url: string; body: string };

/** Replaces the network; returns the list of requests that were made. */
export const mockFetch = (answer: (request: SentRequest) => Response) => {
  const requests: SentRequest[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: string | URL | Request, init: RequestInit = {}) => {
      const request = {
        url: String(input instanceof Request ? input.url : input),
        body: String(init.body ?? ""),
      };
      requests.push(request);
      return answer(request);
    },
  );
  return requests;
};

export const claudeReply = (
  reply: { input?: unknown; stopReason?: string },
  request: SentRequest,
) =>
  Response.json({
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: (JSON.parse(request.body) as { model: string }).model,
    content:
      reply.input === undefined
        ? [{ type: "text", text: "Sorry?" }]
        : [{ type: "tool_use", id: "toolu_test", name: "save", input: reply.input }],
    stop_reason: reply.stopReason ?? "tool_use",
    stop_sequence: null,
    usage: { input_tokens: 1500, output_tokens: 20 },
  });
