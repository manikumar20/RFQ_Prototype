import { afterAll, expect, it, vi } from "vitest";
import type { SpecReview } from "../../src/types/evidence.js";
import { makeUser, sql, startApi } from "../setup/helpers.js";

const api = startApi();
afterAll(() => api.close());

it("a mandatory field may stay empty only with an approved exception", async () => {
  const [superAdmin, admin, buyer] = [await makeUser(1), await makeUser(2), await makeUser(3)];
  const template = await api.call(admin, "POST", "/templates", {
    name: "Unit is mandatory",
    fields: [
      { key: "short_description", required: "ALWAYS" },
      { key: "quantity", required: "ALWAYS" },
      { key: "uom", required: "ALWAYS" },
    ],
  });
  expect(template.status, JSON.stringify(template.body)).toBe(201);
  const { body: rfq } = await api.call(admin, "POST", "/rfqs", { customerRfqNumber: "FX-1", customer: "C" });
  await api.call(admin, "POST", `/rfqs/${rfq.id}/assign`, { assignedUserId: buyer.sub });
  await api.call(admin, "PUT", `/rfqs/${rfq.id}/template`, { templateId: template.body.id });
  const { body: line } = await api.call(buyer, "POST", `/rfqs/${rfq.id}/line-items`, { description: "Valve", quantity: "2" });
  const review = async (): Promise<SpecReview> => (await api.call(buyer, "GET", `/rfqs/${rfq.id}/spec-review`)).body;
  const start = () => api.call(buyer, "POST", `/rfqs/${rfq.id}/product-match/start`);
  const ask = (key: string, reason = "Supplier knows it") =>
    api.call(buyer, "POST", `/rfqs/${rfq.id}/exceptions/field`, { lineItemId: line.id, key, reason });

  const { lines } = await review();
  await api.call(buyer, "POST", `/rfqs/${rfq.id}/spec-review/verify`, {
    fields: lines[0]!.fields.filter((field) => field.value).map(({ key, value }) => ({ lineItemId: line.id, key, value })),
  });
  expect((await start()).status).toBeGreaterThanOrEqual(400);
  expect((await ask("quantity")).body.error.code).toBe("FIELD_NOT_WAIVABLE");
  expect((await ask("uom", " ")).status).toBe(400);
  expect((await ask("uom")).status).toBe(200);
  const unit = async () => (await review()).lines[0]!.fields.find((field) => field.key === "uom")!;
  const { exception } = await unit();
  expect(exception).toMatchObject({ status: "PENDING", scope: "EXCEPTION" });
  // Asking is not enough.
  expect((await start()).status).toBeGreaterThanOrEqual(400);
  expect((await api.call(admin, "POST", `/approvals/${exception!.id}/decision`, { decision: "APPROVED" })).status).toBe(403);
  expect((await api.call(superAdmin, "POST", `/approvals/${exception!.id}/decision`, { decision: "APPROVED" })).status).toBe(200);
  expect(await unit()).toMatchObject({ value: null, status: "EXCEPTION" });
  expect((await review()).readyForSourcing).toBe(true);
  expect((await start()).status).toBeLessThan(300);
  await vi.waitFor(async () => {
    const [row] = await sql("SELECT product_matching_status FROM rfqs WHERE id = $1", [rfq.id]);
    expect(row!.product_matching_status).toBe("COMPLETED");
  }, 10_000);
});
