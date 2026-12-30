import { afterAll, beforeAll, expect, it } from "vitest";
import type { AuthUser } from "../../src/types/auth.js";
import { extractionDone, makeUser, sql, startApi } from "../setup/helpers.js";

const api = startApi();
let buyer: AuthUser;
let rfqId: number;
let lineId: number;
let supplierId: number;

beforeAll(async () => {
  const admin = await makeUser();
  buyer = await makeUser(3);
  rfqId = (
    await api.call(admin, "POST", "/rfqs", { customerRfqNumber: "GATE-1", customer: "C" })
  ).body.id;
  await api.call(admin, "POST", `/rfqs/${rfqId}/assign`, { assignedUserId: buyer.sub });
  await api.call(buyer, "POST", `/rfqs/${rfqId}/email-body`, {
    text: "Item\tDescription\tManufacturer\tPart No\tQty\tUnit\n1\tBall Valve 2in\tCameron\tT31\t4\tPCS",
  });
  await extractionDone(rfqId);
  lineId = (await sql<{ id: number }>("SELECT id FROM rfq_line_items WHERE rfq_id = $1", [rfqId]))[0]!.id;
  supplierId = (
    await sql<{ id: number }>("INSERT INTO suppliers (name, email) VALUES ('Gate supplier', 's@test.example') RETURNING id")
  )[0]!.id;
});
afterAll(() => api.close());

it("suppliers cannot be put on a line before the mandatory fields are verified", async () => {
  const base = `/rfqs/${rfqId}/line-items/${lineId}`;
  const attempts = [
    await api.call(buyer, "POST", `${base}/supplier-match`, { supplierId }),
    await api.call(buyer, "POST", `${base}/suppliers`, { name: "New one", supplierType: "LOCAL" }),
    await api.call(buyer, "POST", `${base}/supplier-match/confirm`, { supplierId }),
    await api.call(buyer, "PUT", `/rfqs/${rfqId}/supplier-selection`, { supplierId, lineItemIds: [lineId], selected: true }),
    await api.call(buyer, "POST", `/rfqs/${rfqId}/enquiries`),
  ];
  expect(attempts.every((attempt) => attempt.status >= 400)).toBe(true);
  expect(await sql("SELECT status FROM rfqs WHERE id = $1", [rfqId])).toEqual([{ status: "REVIEW" }]);
  expect(await sql("SELECT id FROM rfq_supplier_enquiries WHERE rfq_id = $1", [rfqId])).toEqual([]);
});
