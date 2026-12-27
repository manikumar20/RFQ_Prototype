/** The only way this server reaches the RFQ app: its HTTP API, as the signed-in user. */

const API_URL = (process.env.RFQ_API_URL ?? "http://localhost:3001/api").replace(/\/$/, "");
const REQUEST_TIMEOUT_MS = 60_000;
const UNAUTHORIZED = 401;

export type Json = Record<string, any>;
export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

let token: string | null = null;
let signedInWithSettings = false;

/** stdout carries the MCP protocol, so logs go to stderr only. */
export const log = (message: string) => {
  process.stderr.write(`[rfq-mcp] ${message}\n`);
};

const request = async (method: Method, path: string, body?: unknown) => {
  try {
    return await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(
        "The RFQ app took too long to answer. The action may still have happened, so check before trying again.",
      );
    }
    throw new Error(
      `Cannot reach the RFQ app at ${API_URL}. Start it with "npm run dev" in the project folder.`,
    );
  }
};

const readBody = async (response: Response): Promise<any> => {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const failure = (status: number, body: any) => {
  const message = body?.error?.message ?? `The RFQ app answered with status ${status}.`;
  const details = body?.error?.details;
  return new Error(
    `${message} (status ${status})${details ? ` Details: ${JSON.stringify(details)}` : ""}`,
  );
};

const signIn = async (email: string, password: string) => {
  token = null;
  const response = await request("POST", "/auth/login", { email, password });
  const body = await readBody(response);
  if (!response.ok) throw failure(response.status, body);
  token = body.accessToken as string;
  return body.user as Json;
};

export const login = async (email: string, password: string) => {
  const user = await signIn(email, password);
  signedInWithSettings = false;
  return user;
};

const signInWithSettings = async () => {
  const email = process.env.RFQ_EMAIL;
  const password = process.env.RFQ_PASSWORD;
  if (!email || !password) return false;
  await signIn(email, password);
  signedInWithSettings = true;
  return true;
};

export const api = async <T = any>(
  method: Method,
  path: string,
  body?: unknown,
): Promise<T> => {
  if (!token && !(await signInWithSettings())) {
    throw new Error("Not signed in. Use auth_login first.");
  }
  let response = await request(method, path, body);
  if (response.status === UNAUTHORIZED) {
    token = null;
    if (!signedInWithSettings || !(await signInWithSettings())) {
      throw new Error("The session has expired. Use auth_login to sign in again.");
    }
    response = await request(method, path, body);
  }
  const data = await readBody(response);
  if (!response.ok) throw failure(response.status, data);
  return data as T;
};

export const health = async () => {
  const response = await request("GET", "/health");
  return readBody(response);
};

export const query = (values: Record<string, unknown>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
};
