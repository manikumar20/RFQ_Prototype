import { beforeEach, expect, it, vi } from "vitest";
import { createDemoCases } from "../../config/demoCases.js";
import { findMicrosoftAccountByUserId, upsertMicrosoftAccount } from "../../src/db/mail/mailDb.js";
import { completeMicrosoftConnect, microsoftConnectUrl, microsoftStatus } from "../../src/services/mail/mailService.js";
import { graphListMailboxSince, graphSendMail } from "../../src/services/mail/microsoftGraph.js";
import { makeUser, sql } from "../setup/helpers.js";

/** MAIL_MODE=live against a fake network: no request leaves the test. */
vi.hoisted(() => {
  Object.assign(process.env, {
    MAIL_MODE: "live", MICROSOFT_CLIENT_ID: "client", MICROSOFT_CLIENT_SECRET: "secret", MICROSOFT_TENANT_ID: "common",
    MICROSOFT_REDIRECT_URI: "http://localhost:3001/api/auth/microsoft/callback",
  });
});

const requests: { url: string; init: RequestInit }[] = [];
let answer: (url: string) => Response;
beforeEach(() => {
  requests.length = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    requests.push({ url, init });
    return answer(url);
  });
});
const mail = { sendKey: "k", to: "sales@supplier.com", subject: "RFQ", html: "<p>Hi</p>" };

it("signs in at Microsoft and stores the real mailbox", async () => {
  const user = await makeUser(3);
  const page = new URL(microsoftConnectUrl(user.sub));
  expect(page.origin).toBe("https://login.microsoftonline.com");
  expect(Object.fromEntries(page.searchParams)).toMatchObject({
    client_id: "client", redirect_uri: "http://localhost:3001/api/auth/microsoft/callback",
  });
  expect(page.search).not.toContain("secret");

  answer = (url) =>
    url.includes("/token")
      ? Response.json({ access_token: "real-token", refresh_token: "real-refresh", expires_in: 3600 })
      : Response.json({ id: "ms-1", displayName: "Buyer", mail: "buyer@company.com" });
  await completeMicrosoftConnect("code", page.searchParams.get("state")!);
  expect(await microsoftStatus(user.sub)).toMatchObject({ connected: true, email: "buyer@company.com" });
  expect((await findMicrosoftAccountByUserId(user.sub))!.accessToken).toBe("real-token");
  expect(JSON.stringify(await sql("SELECT * FROM user_microsoft_accounts"))).not.toContain("real-token");
});

it("does not count a simulated connection as connected", async () => {
  const user = await makeUser(3);
  const token = `mock-${user.sub}`;
  await upsertMicrosoftAccount({
    userId: user.sub, microsoftId: "", email: "", displayName: "", accessToken: token, refreshToken: token,
    tokenExpiresAt: "2099-01-01T00:00:00Z",
  }).catch(() => undefined);
  expect(await microsoftStatus(user.sub)).toMatchObject({ connected: false });
});

it("sends through Microsoft, but never to a sample address", async () => {
  answer = () => new Response(null, { status: 202 });
  await graphSendMail("real-token", mail);
  expect(requests).toHaveLength(1);
  expect(requests[0]!.url).toBe("https://graph.microsoft.com/v1.0/me/sendMail");
  expect(JSON.parse(String(requests[0]!.init.body)).message.toRecipients).toEqual([{ emailAddress: { address: mail.to } }]);

  await expect(graphSendMail("real-token", { ...mail, to: "sales@gulf.example" })).rejects.toMatchObject({ code: "SAMPLE_ADDRESS" });
  await expect(createDemoCases()).rejects.toThrow("MAIL_MODE=mock");
  expect(requests).toHaveLength(1);
});

it("tells a refusal from an unknown result", async () => {
  answer = () => Response.json({ error: { message: "Too many" } }, { status: 429 });
  await expect(graphSendMail("t", mail)).rejects.toMatchObject({ statusCode: 400 });
  answer = () => Response.json({}, { status: 503 });
  await expect(graphSendMail("t", mail)).rejects.toMatchObject({ statusCode: 502 });
});

it("reads the connected RFQ mailbox as itself", async () => {
  answer = () => Response.json({ value: [] });
  await graphListMailboxSince("t", "rfq@company.com", "2026-01-01T00:00:00.000Z");
  expect(requests[0]!.url).toContain("/v1.0/me/mailFolders/inbox/messages?");
});
