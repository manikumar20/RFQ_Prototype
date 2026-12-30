import { createRequire } from "node:module";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { AuthUser } from "../../src/types/auth.js";
import type { SpecReview } from "../../src/types/evidence.js";
import { extractionDone, makeUser, sql, startApi } from "../setup/helpers.js";

const XLSX = createRequire(import.meta.url)("xlsx");
const api = startApi();
let admin: AuthUser;
let buyer: AuthUser;
let counter = 0;

const sheet = (rows: (string | number)[][]) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Items");
  return new Blob([XLSX.write(book, { type: "buffer", bookType: "xlsx" })]);
};

const newRfq = async () => {
  counter += 1;
  const { body } = await api.call(admin, "POST", "/rfqs", {
    customerRfqNumber: `EXT-${counter}`,
    buyerEmail: "buyer@test.example",
  });
  const assigned = await api.call(admin, "POST", `/rfqs/${body.id}/assign`, { assignedUserId: buyer.sub });
  expect(assigned.status, JSON.stringify(assigned.body)).toBe(200);
  return body.id as number;
};

const upload = async (rfqId: number, files: Record<string, Blob>) => {
  const form = new FormData();
  const names = Object.keys(files);
  const group = names.length > 1;
  for (const name of names) form.append(group ? "files" : "file", files[name]!, name);
  const path = `/rfqs/${rfqId}/documents${group ? "/group" : ""}`;
  const saved = await api.call(admin, "POST", path, form);
  expect(saved.status, JSON.stringify(saved.body)).toBe(201);
  await extractionDone(rfqId);
};

const review = async (rfqId: number): Promise<SpecReview> =>
  (await api.call(admin, "GET", `/rfqs/${rfqId}/spec-review`)).body;

const HEAD = ["Item", "Description", "Manufacturer", "Part No", "Qty", "Unit"];

beforeAll(async () => {
  admin = await makeUser();
  buyer = await makeUser(3);
});
afterAll(() => api.close());

it("documents uploaded as one group become one list, each value keeping its own document", async () => {
  const rfqId = await newRfq();
  await upload(rfqId, {
    "list.xlsx": sheet([HEAD, [1, "Ball Valve 2in 600#", "", "", 4, "PCS"], [2, "Gate Valve 4in 300#", "", "", 2, "PCS"]]),
    "makers.xlsx": sheet([HEAD, [1, "Ball Valve 2in 600#", "Cameron", "T31", 4, "PCS"]]),
  });
  const { lines } = await review(rfqId);
  expect(lines).toHaveLength(2);
  const makers = lines[0]!.fields.find((row) => row.key === "manufacturers")!;
  expect(makers.value).toMatch(/Cameron/);
  expect(makers.evidence).toMatchObject({ documentName: "makers.xlsx" });
  expect(lines[0]!.fields.find((row) => row.key === "quantity")!.evidence).toMatchObject({
    documentName: "list.xlsx",
  });
});

it("warns when the stated line count and the lines found differ, or none are found", async () => {
  const rfqId = await newRfq();
  await upload(rfqId, {
    "short.xlsx": sheet([HEAD, [1, "Ball Valve 2in 600#", "Cameron", "T31", 4, "PCS"], ["Total items: 5"]]),
  });
  const warnings = async () =>
    (await api.call(admin, "GET", `/rfqs/${rfqId}`)).body.documents.map(
      (row: { extractionWarnings: string[] }) => row.extractionWarnings,
    );
  expect((await warnings())[0][0]).toMatch(/states 5 line item\(s\), but 1/);

  const empty = await newRfq();
  await upload(empty, { "empty.xlsx": sheet([["Hello"], ["Nothing to buy"]]) });
  const { body } = await api.call(admin, "GET", `/rfqs/${empty}`);
  expect(body.documents[0]).toMatchObject({
    extractionStatus: "COMPLETED",
    extractionWarnings: [expect.stringMatching(/No line items/)],
  });
});

it("a line with several makers is split at sourcing and each part keeps its evidence", async () => {
  const rfqId = await newRfq();
  await upload(rfqId, { "empty.xlsx": sheet([["Hello"], ["Nothing to buy"]]) });
  const created = await api.call(admin, "POST", `/rfqs/${rfqId}/line-items`, {
    customerItemNumber: "10",
    description: "Pressure gauge 0-10 bar",
    quantity: "3",
    unitOfMeasure: "PCS",
    manufacturers: [
      { name: "WIKA", partNumber: "W1" },
      { name: "Ashcroft", partNumber: "A1" },
    ],
  });
  expect(created.status).toBe(201);
  // Typed by a user, so there is nothing left to verify.
  const started = await api.call(admin, "POST", `/rfqs/${rfqId}/product-match/start`);
  expect(started.status, JSON.stringify(started.body)).toBeLessThan(300);
  const { lines, readyForSourcing } = await review(rfqId);
  expect(lines.map((line) => line.customerItemNumber)).toEqual(["10.1", "10.2"]);
  expect(readyForSourcing).toBe(true);
  expect(
    await sql("SELECT DISTINCT status FROM rfq_field_evidence WHERE line_id = $1", [
      lines[1]!.lineItemId,
    ]),
  ).toEqual([{ status: "VERIFIED" }]);
});

it("deleting an RFQ keeps its audit trail and source record", async () => {
  const rfqId = await newRfq();
  expect((await api.call(admin, "DELETE", `/rfqs/${rfqId}`)).status).toBe(204);
  expect(await sql("SELECT 1 FROM rfqs WHERE id = $1", [rfqId])).toEqual([]);
  expect(await sql("SELECT relation FROM rfq_source_snapshots WHERE rfq_id = $1", [rfqId])).toHaveLength(1);
  const [last] = await sql(
    "SELECT action, actor_email FROM audit_events WHERE rfq_id = $1 ORDER BY id DESC LIMIT 1",
    [rfqId],
  );
  expect(last).toEqual({ action: "rfq.deleted", actor_email: admin.email });
});
