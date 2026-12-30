import fs from "node:fs/promises";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { saveIntakeMailbox } from "../../src/db/mail/intakeDb.js";
import { sha256, storedFilePath } from "../../src/services/rfq/documentFiles.js";
import { recordRfqEmail } from "../../src/services/rfq/emailIntakeService.js";
import { checkRfqIntakeNow } from "../../src/services/mail/intakePoller.js";
import { NO_NUMBER_NOTE, parseIntakeSubject } from "../../src/services/mail/intakeParser.js";
import type { AuthUser } from "../../src/types/auth.js";
import { extractionDone, makeUser, sql, startApi } from "../setup/helpers.js";

const api = startApi();
let admin: AuthUser;

const rfqs = () =>
  sql<{ id: number; customer_rfq_number: string; status: string }>(
    "SELECT id, customer_rfq_number, status FROM rfqs ORDER BY id",
  );
const documents = (rfqId: number) =>
  sql("SELECT * FROM rfq_documents WHERE rfq_id = $1 ORDER BY id", [rfqId]);
const snapshots = (rfqId: number) =>
  sql("SELECT * FROM rfq_source_snapshots WHERE rfq_id = $1 ORDER BY id", [rfqId]);

it.each([
  ["PR10209001-RFQ6000159001-Valves", "RFQ6000159001"],
  ["RFQ TEST-001: Steel brackets – quote requested by 8 January 2027", "TEST-001"],
  ["RFQ No: 77812 pumps", "77812"],
  ["RFQ #A17", "A17"],
  ["Our RFQ 2027/044", "2027/044"],
  ["RFQ due 8 January 2027", ""],
  ["RFQ 2in ball valves", ""],
  ["RE: Enquiry RFQ-1003", ""],
  ["RE: RFQ RFQ-1003", ""],
])("finds the RFQ No. in %s", (subject, number) => {
  expect(parseIntakeSubject(subject).customerRfqNumber).toBe(number);
});

beforeAll(async () => {
  admin = await makeUser();
  await saveIntakeMailbox({
    provider: "MICROSOFT",
    email: "rfq@test.example",
    displayName: "RFQ",
    accessToken: "mock-token",
    refreshToken: "mock-refresh",
    tokenExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
    connectedBy: admin.sub,
  });
});
afterAll(() => api.close());

it("creates one case per RFQ email with its source, documents and lines", async () => {
  expect(await checkRfqIntakeNow()).toEqual({ CREATED: 3, SKIPPED: 2 });
  const all = await rfqs();
  expect(all).toHaveLength(3);
  for (const { id } of all) await extractionDone(id);
  expect((await rfqs()).map((rfq) => rfq.status)).toEqual(["REVIEW", "REVIEW", "REVIEW"]);

  const [valves, pumps, bearings] = all;
  const [source] = await snapshots(valves!.id);
  expect(source).toMatchObject({ relation: "ORIGINAL", raw_reference: "mock-intake-1" });
  const raw = await fs.readFile(storedFilePath(String(source!.raw_stored_name)));
  expect(sha256(raw)).toBe(source!.hash);

  const [list] = await documents(valves!.id);
  expect(list).toMatchObject({
    file_name: "RFQ6000159001 item list.xlsx",
    extraction_status: "COMPLETED",
    source_snapshot_id: source!.id,
    expected_line_count: 3,
    extraction_warnings: [],
  });
  const lines = await sql(
    "SELECT quantity, unit_of_measure FROM rfq_line_items WHERE rfq_id = $1 ORDER BY id",
    [valves!.id],
  );
  expect(lines.map((line) => line.quantity)).toEqual(["4", "2", "25"]);

  // A file that is not an RFQ document is recorded, not saved.
  expect(await documents(pumps!.id)).toHaveLength(1);
  expect((await snapshots(pumps!.id))[0]!.attachments).toMatchObject([
    { name: "Pump spares.xlsx", saved: true },
    { name: "drawings.zip", saved: false },
  ]);

  // No attachment: the email text itself is read.
  expect(await documents(bearings!.id)).toMatchObject([
    { file_name: "Email body.txt", extraction_status: "COMPLETED" },
  ]);
  const [count] = await sql(
    "SELECT COUNT(*)::int AS n FROM rfq_line_items WHERE rfq_id = $1",
    [bearings!.id],
  );
  expect(count!.n).toBe(2);
});

it("replaying the same emails changes nothing, even when the inbox log is lost", async () => {
  const before = await sql("SELECT COUNT(*)::int AS n FROM rfq_documents");
  expect(await checkRfqIntakeNow()).toEqual({});
  await sql("DELETE FROM rfq_intake_emails");
  expect(await checkRfqIntakeNow()).toEqual({ EXISTING: 3, SKIPPED: 2 });
  expect(await rfqs()).toHaveLength(3);
  expect(await sql("SELECT COUNT(*)::int AS n FROM rfq_documents")).toEqual(before);
  expect(await sql("SELECT COUNT(*)::int AS n FROM rfq_source_snapshots")).toEqual([{ n: 3 }]);
});

it("Check now reads an RFQ email again that had no readable number before", async () => {
  await sql("UPDATE rfq_intake_emails SET status = 'SKIPPED', rfq_id = NULL, note = $1 WHERE message_id = 'mock-intake-1'", [NO_NUMBER_NOTE]);
  expect(await checkRfqIntakeNow()).toEqual({ EXISTING: 1 });
  expect(await checkRfqIntakeNow()).toEqual({});
});

const email = (id: string, number: string, fileName: string, content = "%PDF-1.4 new") => ({
  provider: "MICROSOFT",
  message: {
    id,
    subject: "Revised enquiry",
    fromEmail: "buyer@test.example",
    bodyText: "See attached.",
    receivedAt: new Date().toISOString(),
  },
  source: {
    raw: Buffer.from(`raw ${id}`),
    attachments: [
      { name: fileName, contentType: "application/pdf", content: Buffer.from(content) },
    ],
  },
  header: {
    customerRfqNumber: number, docNumber: "", customer: "", companyName: "",
    deliveryAddress: "", closingDate: "", closingTime: "", deliveryDate: "",
    buyerEmail: "", deliveryLocation: "",
  },
  headerSources: [],
  aiCallId: null,
  onRecorded: async () => undefined,
});

it("a different email with the same RFQ No. joins the case; its files are kept, not read", async () => {
  const [valves] = await rfqs();
  const result = await recordRfqEmail(
    email("follow-up-1", valves!.customer_rfq_number, "revision.pdf"),
  );
  expect(result).toMatchObject({ created: false, rfqId: valves!.id });
  expect(await rfqs()).toHaveLength(3);
  expect((await snapshots(valves!.id)).map((row) => row.relation)).toEqual([
    "ORIGINAL",
    "FOLLOW_UP",
  ]);
  const saved = await documents(valves!.id);
  expect(saved.at(-1)).toMatchObject({
    file_name: "revision.pdf",
    extraction_status: "NOT_STARTED",
  });
  expect((await rfqs())[0]!.status).toBe("REVIEW");
});

it("two emails with one new RFQ No. at the same time still give one case", async () => {
  const results = await Promise.allSettled([
    recordRfqEmail(email("race-1", "RACE-1", "a.zip")),
    recordRfqEmail(email("race-2", "RACE-1", "b.zip")),
  ]);
  expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
  const found = (await rfqs()).filter((rfq) => rfq.customer_rfq_number === "RACE-1");
  expect(found).toHaveLength(1);
  expect(await snapshots(found[0]!.id)).toHaveLength(2);
  await extractionDone(found[0]!.id);
});

it("a failure half-way leaves no case and no files behind", async () => {
  const files = (await fs.readdir(storedFilePath("."))).length;
  await expect(
    recordRfqEmail({
      ...email("broken", "BROKEN-1", "c.pdf"),
      onRecorded: async () => {
        throw new Error("disk full");
      },
    }),
  ).rejects.toThrow("disk full");
  expect((await rfqs()).some((rfq) => rfq.customer_rfq_number === "BROKEN-1")).toBe(false);
  expect((await fs.readdir(storedFilePath("."))).length).toBe(files);
});

it("a document that cannot be read stays, says why, and can be tried again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const [valves] = await rfqs();
  await sql("UPDATE rfqs SET assigned_user_id = $2 WHERE id = $1", [valves!.id, admin.sub]);
  const revision = (await documents(valves!.id)).at(-1)!;
  const path = `/rfqs/${valves!.id}/documents/${revision.id}/extract`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    expect((await api.call(admin, "POST", path)).status).toBe(200);
    await extractionDone(valves!.id);
    expect((await documents(valves!.id)).at(-1)).toMatchObject({
      extraction_status: "FAILED",
      extraction_error: expect.stringMatching(/could not be read/),
    });
  }
  // The lines of the other document are untouched.
  const { body } = await api.call(admin, "GET", `/rfqs/${valves!.id}`);
  expect(body.lineItems).toHaveLength(3);
  expect(body.status).toBe("REVIEW");
  expect(body.sources).toHaveLength(2);

  const email = await api.call(
    admin, "GET", `/rfqs/${valves!.id}/sources/${body.sources[0].id}/email`,
  );
  expect(email.body).toMatch(/Falcon Petroleum/);
});
