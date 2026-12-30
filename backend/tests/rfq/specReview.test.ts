import { afterAll, beforeAll, expect, it } from "vitest";
import type { AuthUser } from "../../src/types/auth.js";
import type { SpecReview, SpecReviewField } from "../../src/types/evidence.js";
import { extractionDone, makeUser, sql, startApi } from "../setup/helpers.js";

const api = startApi();
let admin: AuthUser;
let buyer: AuthUser;
let rfqId: number;

const EMAIL = `Please quote for the items below.
Item\tDescription\tManufacturer\tPart No\tQty\tUnit
1\tBall Valve Full Bore 2in 600#\tCameron\tT31-2-600-RF\t4\tPCS
2\tGate Valve 4in 300# Flanged\tVelan\tF10-3054C\t\tPCS`;

const review = async (): Promise<SpecReview> =>
  (await api.call(buyer, "GET", `/rfqs/${rfqId}/spec-review`)).body;
const post = (action: string, body: unknown, user = buyer) =>
  api.call(user, "POST", `/rfqs/${rfqId}/spec-review/${action}`, body);
const field = (fields: SpecReviewField[], key: string) =>
  fields.find((row) => row.key === key)!;
const startSourcing = () =>
  api.call(buyer, "POST", `/rfqs/${rfqId}/product-match/start`);
const verifyLine = async (index: number) => {
  const line = (await review()).lines[index]!;
  const fields = line.fields
    .filter((row) => row.required && row.value)
    .map((row) => ({ lineItemId: line.lineItemId, key: row.key, value: row.value }));
  return post("verify", { fields });
};

beforeAll(async () => {
  admin = await makeUser();
  buyer = await makeUser(3);
  const created = await api.call(admin, "POST", "/rfqs", {
    customerRfqNumber: "SPEC-1",
    customer: "Test customer",
    buyerEmail: "buyer@test.example",
  });
  expect(created.status).toBe(201);
  rfqId = created.body.id;
  await api.call(admin, "POST", `/rfqs/${rfqId}/assign`, { assignedUserId: buyer.sub });
  expect(
    (await api.call(buyer, "POST", `/rfqs/${rfqId}/email-body`, { text: EMAIL })).status,
  ).toBe(201);
  await extractionDone(rfqId);
});
afterAll(() => api.close());

it("a manual RFQ keeps the form as its original source", async () => {
  const { body } = await api.call(buyer, "GET", `/rfqs/${rfqId}`);
  expect(body.sources).toMatchObject([{ relation: "ORIGINAL", source: "MANUAL" }]);
  const customer = (await review()).header.find((row) => row.value === "Test customer")!;
  expect(customer).toMatchObject({ status: "VERIFIED", evidence: { origin: "MANUAL" } });
});

it("every read value shows where it came from; a value that is not there stays empty", async () => {
  const { lines, readyForSourcing } = await review();
  expect(readyForSourcing).toBe(false);
  expect(lines).toHaveLength(2);
  for (const line of lines) {
    for (const row of line.fields.filter((entry) => entry.value)) {
      expect(row.evidence, `${line.description}: ${row.key}`).not.toBeNull();
      expect(row.status).toBe("UNVERIFIED");
    }
  }
  const quantity = field(lines[0]!.fields, "quantity");
  expect(quantity).toMatchObject({ value: "4", required: true });
  expect(quantity.evidence).toMatchObject({
    origin: "AI",
    documentName: "Email body.txt",
    documentVersion: 1,
    sourceCheck: "FOUND",
    span: expect.stringContaining("Ball Valve"),
    unit: expect.any(String),
    confidence: expect.any(Number),
  });
  const missing = field(lines[1]!.fields, "quantity");
  expect(missing.value).toBeNull();
  // The app itself asks for the missing mandatory value.
  expect(missing.clarification).toMatchObject({ createdByName: "" });
  expect(lines[1]!.problems).toContain("Quantity is missing.");
});

it("sourcing is refused while mandatory fields are missing or unverified", async () => {
  expect(await startSourcing()).toMatchObject({
    status: 400,
    body: { error: { code: "REQUIRED_FIELDS_MISSING" } },
  });
  const line = (await review()).lines[1]!;
  const wrong = { lineItemId: line.lineItemId, key: "quantity", value: "a few" };
  expect((await post("correct", wrong)).status).toBe(400);
  const { body } = await post("correct", { ...wrong, value: "7" });
  expect(field(body.lines[1].fields, "quantity")).toMatchObject({
    value: "7",
    status: "CORRECTED",
    clarification: null,
    exception: null,
    evidence: { correctedByName: buyer.name },
  });
  expect(await startSourcing()).toMatchObject({
    status: 400,
    body: { error: { code: "REQUIRED_FIELDS_UNVERIFIED" } },
  });
});

it("a value can only be verified as it stands", async () => {
  const line = (await review()).lines[0]!;
  const ref = { lineItemId: line.lineItemId, key: "quantity" };
  expect((await post("verify", { fields: [{ ...ref, value: "5" }] })).status).toBe(409);
  const stranger = await makeUser(3);
  expect((await post("verify", { fields: [{ ...ref, value: "4" }] }, stranger)).status)
    .toBeGreaterThanOrEqual(403);
  expect((await post("verify", { fields: [{ ...ref, key: "nonsense", value: "4" }] })).status).toBe(404);
});

it("an edit in the line form counts as a correction and keeps what was read", async () => {
  const detail = (await api.call(buyer, "GET", `/rfqs/${rfqId}`)).body;
  const line = detail.lineItems[0];
  const saved = await api.call(buyer, "PATCH", `/rfqs/${rfqId}/line-items/${line.id}`, {
    ...line,
    quantity: "6",
  });
  expect(saved.status).toBe(200);
  expect(field((await review()).lines[0]!.fields, "quantity")).toMatchObject({
    value: "6",
    status: "CORRECTED",
    evidence: { extractedValue: "4" },
  });
});

it("asking for clarification puts a verified field in doubt again", async () => {
  expect((await verifyLine(0)).status).toBe(200);
  expect((await verifyLine(1)).status).toBe(200);
  expect((await review()).readyForSourcing).toBe(true);
  const line = (await review()).lines[0]!;
  await post("clarification", {
    lineItemId: line.lineItemId, key: "quantity", note: "4 or 6?",
  });
  expect((await review()).readyForSourcing).toBe(false);
  expect((await startSourcing()).status).toBe(400);
});

it("sourcing starts once every mandatory field is verified, and is on the audit trail", async () => {
  expect((await verifyLine(0)).status).toBe(200);
  expect((await startSourcing()).status).toBeLessThan(300);
  expect((await review()).editable).toBe(false);
  const line = (await review()).lines[0]!;
  expect(
    (await post("correct", { lineItemId: line.lineItemId, key: "quantity", value: "9" })).status,
  ).toBe(400);
  const actions = (
    await sql<{ action: string }>("SELECT action FROM audit_events WHERE rfq_id = $1", [rfqId])
  ).map((row) => row.action);
  expect(actions).toEqual(
    expect.arrayContaining([
      "rfq.created", "rfq.source_captured", "rfq.assigned", "document.added",
      "document.extracted", "clarification.requested", "clarification.closed",
      "field.corrected", "field.verified", "rfq.sourcing_started", "rfq.status_changed",
    ]),
  );
});
