import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ingestInboxForUser } from "../../src/services/mail/mailPoller.js";
import type { SupplierEnquiry } from "../../src/types/rfq.js";
import { makeFlow, makeSupplier, type Flow } from "../setup/flow.js";
import { makeUser, sql, startApi } from "../setup/helpers.js";
import { mailbox } from "../setup/mailbox.js";

vi.mock("../../src/services/external/mockMail.js", async (original) =>
  (await import("../setup/mailbox.js")).mailboxMock(original as never),
);

const api = startApi();
const f = makeFlow(api.call);
let flow: Flow;
let enquiryId: number;
const SUPPLIER = "sales@reply-supplier.example";
afterAll(() => api.close());

const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const pdf = (text: string) => Buffer.from(`%PDF-1.4\n${text}\n%%EOF`);

beforeAll(async () => {
  flow = await f.start();
  await f.addSupplier(flow, await makeSupplier("Replying", { email: SUPPLIER }));
  await f.connectMail(flow.buyer);
  [enquiryId] = (await f.approveEnquiries(flow)) as [number];
  await f.send(flow, [enquiryId]);
  await vi.waitFor(async () => {
    const [row] = await sql("SELECT status FROM outbox_actions WHERE rfq_id = $1", [flow.rfqId]);
    if (row?.status !== "SENT") throw new Error("Not sent yet");
  }, { timeout: 10_000, interval: 20 });
});

const receive = async (...mails: NonNullable<typeof mailbox.inbox>) => {
  mailbox.inbox = [...(mailbox.inbox ?? []), ...mails];
  return ingestInboxForUser(flow.buyer.sub);
};
const replies = async () => {
  const detail = await f.ok(flow.buyer, "GET", `/rfqs/${flow.rfqId}`);
  return (detail.enquiries as SupplierEnquiry[]).find((row) => row.id === enquiryId)!.replies!;
};
const triage = async (user = flow.buyer) => (await api.call(user, "GET", "/replies/triage")).body.items;

it("links a reply, keeps its files, and refuses unsafe ones with a note", async () => {
  await receive({
    id: "r1", from: SUPPLIER.toUpperCase(), subject: `RE: Enquiry #E${enquiryId}`, body: "Quote attached", receivedAt: at(1),
    files: [
      { name: "Quote.pdf", content: pdf("first") },
      { name: "setup.exe", content: Buffer.from("MZ") },
      { name: "fake.pdf", content: Buffer.from("not a pdf") },
      { name: "logo.png", content: Buffer.from("x"), isInline: true },
    ],
  });
  const [reply] = await replies();
  expect(reply).toMatchObject({ fromEmail: SUPPLIER, isLate: false, supersededBy: null });
  expect(reply!.attachments.map(({ fileName, saved, version }) => ({ fileName, saved, version }))).toEqual([
    { fileName: "Quote.pdf", saved: true, version: 1 },
    { fileName: "setup.exe", saved: false, version: 1 },
    { fileName: "fake.pdf", saved: false, version: 1 },
  ]);
  expect(reply!.attachments[1]!.note).not.toBe("");
  const path = `/replies/attachments/${reply!.attachments[0]!.id}/download`;
  expect((await api.call(flow.buyer, "GET", path)).body).toContain("first");
  expect((await api.call(await makeUser(3), "GET", path)).status).toBe(404);
  expect((await api.call(flow.buyer, "GET", `/replies/attachments/${reply!.attachments[1]!.id}/download`)).status).toBe(404);
});

it("a later quote supersedes the earlier one, which is kept; a thank-you does not", async () => {
  await receive(
    { id: "r2", from: SUPPLIER, subject: `RE: Enquiry #E${enquiryId}`, receivedAt: at(2), files: [{ name: "quote.PDF", content: pdf("second") }] },
    { id: "r3", from: SUPPLIER, subject: `RE: Enquiry #E${enquiryId}`, body: "Thank you", receivedAt: at(3) },
  );
  const [first, second, thanks] = await replies();
  expect(first!.supersededBy).toBe(second!.id);
  expect(second!.supersededBy).toBeNull();
  expect(second!.attachments[0]!.version).toBe(2);
  expect(thanks!.supersededBy).toBeNull();
});

it("flags a reply after the deadline, and reading the inbox again adds nothing", async () => {
  await receive({ id: "late", from: SUPPLIER, subject: `RE: Enquiry #E${enquiryId}`, receivedAt: at(8 * 24 * 60) });
  expect((await replies()).at(-1)!.isLate).toBe(true);
  const before = (await replies()).length;
  expect(await receive()).toBe(0);
  expect((await replies()).length).toBe(before);
});

it("everything that may be a reply but is unclear waits in triage; other mail is left alone", async () => {
  const [{ internal_id: number }] = (await sql<{ internal_id: string }>("SELECT internal_id FROM rfqs WHERE id = $1", [flow.rfqId])) as [{ internal_id: string }];
  await receive(
    { id: "t1", from: SUPPLIER, subject: "Our offer", receivedAt: at(4), files: [{ name: "offer.pdf", content: pdf("offer") }] },
    { id: "t2", from: "someone@gmail.com", subject: `Quote for ${number}`, receivedAt: at(5) },
    { id: "t3", from: "other@reply-supplier.example", subject: "Hello", receivedAt: at(6) },
    { id: "x1", from: "news@digest.example", subject: "Weekly news", receivedAt: at(7) },
  );
  const items = await triage();
  expect(items.map((item: { fromEmail: string }) => item.fromEmail)).toEqual([SUPPLIER, "someone@gmail.com", "other@reply-supplier.example"]);
  expect(items.every((item: { reason: string }) => item.reason)).toBe(true);
  expect(items[0].enquiries[0]).toMatchObject({ enquiryId, suggested: true });
  expect(await sql("SELECT 1 FROM reply_triage WHERE graph_message_id = 'x1'")).toEqual([]);

  // Only the mailbox owner and admins see it.
  expect(await triage(await makeUser(3))).toEqual([]);
  expect(await triage(flow.admin)).toHaveLength(3);
  expect((await api.call(await makeUser(3), "POST", `/replies/triage/${items[0].id}/link`, { enquiryId })).status).toBe(404);

  await f.ok(flow.buyer, "POST", `/replies/triage/${items[0].id}/link`, { enquiryId });
  expect((await replies()).find((reply) => reply.subject === "Our offer")!.attachments).toMatchObject([{ fileName: "offer.pdf", saved: true }]);
  expect((await api.call(flow.buyer, "POST", `/replies/triage/${items[0].id}/link`, { enquiryId })).body.error.code).toBe("REPLY_SETTLED");
  expect((await api.call(flow.buyer, "POST", `/replies/triage/${items[1].id}/dismiss`, { reason: " " })).status).toBe(400);
  await f.ok(flow.buyer, "POST", `/replies/triage/${items[1].id}/dismiss`, { reason: "Not a supplier" });
  expect(await triage()).toHaveLength(1);
  expect(await receive()).toBe(0);
});

it("a reply that fails to store is read again next time, and none is lost over several pages", async () => {
  mailbox.brokenFiles.add("b1");
  mailbox.pageSize = 10;
  const many = Array.from({ length: 35 }, (_, index) => ({
    id: `m${index}`, from: SUPPLIER, subject: `RE: Enquiry #E${enquiryId} part ${index}`, receivedAt: at(20 + index),
  }));
  const before = (await replies()).length;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await receive({ id: "b1", from: SUPPLIER, subject: `RE: Enquiry #E${enquiryId}`, receivedAt: at(15) }, ...many);
  expect((await replies()).length).toBe(before + 35);
  mailbox.brokenFiles.clear();
  await receive();
  expect((await replies()).length).toBe(before + 36);
  mailbox.pageSize = 50;
});
