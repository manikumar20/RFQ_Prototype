import { afterAll, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { ingestInboxForUser } from "../../src/services/mail/mailPoller.js";
import type { getQuotesView } from "../../src/services/quotes/quoteService.js";
import { evidencePack } from "../../src/services/reports/evidencePack.js";
import type { AuthUser } from "../../src/types/auth.js";
import { makeFlow, makeSupplier, type Flow } from "../setup/flow.js";
import { makeUser, sql, startApi } from "../setup/helpers.js";

type View = Awaited<ReturnType<typeof getQuotesView>>;
const api = startApi();
const f = makeFlow(api.call);
afterAll(() => api.close());

const addRates = async (admin: AuthUser) => {
  for (const [currency, rate] of [["USD", 3.67], ["EUR", 4]] as const) {
    await f.ok(admin, "POST", "/fx-rates", { currency, rate, rateDate: "2026-01-02", source: "Test" });
  }
};

/** From a new RFQ to read quotes of three suppliers on two lines. */
const quoted = async () => {
  const flow = await f.start(["4", "2"]);
  const suppliers = [await makeSupplier("A"), await makeSupplier("B"), await makeSupplier("C")];
  for (const supplier of suppliers) for (const index of [0, 1]) await f.addSupplier(flow, supplier, index);
  await f.connectMail(flow.buyer);
  const ids = await f.approveEnquiries(flow);
  await f.ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/enquiries/send`, { enquiryIds: ids });
  await vi.waitFor(async () => {
    const rows = await sql("SELECT 1 FROM outbox_actions WHERE rfq_id = $1 AND status = 'SENT'", [flow.rfqId]);
    if (rows.length !== 3) throw new Error("Not sent yet");
  }, { timeout: 10_000, interval: 20 });
  await ingestInboxForUser(flow.buyer.sub);
  await addRates(flow.admin);
  return { flow, suppliers };
};
const view = (flow: Flow): Promise<View> => f.ok(flow.buyer, "GET", `/rfqs/${flow.rfqId}/quotes`);
const confirmAll = async (flow: Flow) => {
  for (const { id, currency, validUntil, deliveryTerms, paymentTerms, freight, taxes, exclusions, lines } of (await view(flow)).quotes) {
    await f.ok(flow.buyer, "PUT", `/rfqs/${flow.rfqId}/quotes/${id}`, {
      currency, validUntil, deliveryTerms, paymentTerms, freight, taxes, exclusions,
      lines: lines.map((line) => ({ ...line, compliant: true })),
    });
  }
  return view(flow);
};
const best = (current: View) =>
  current.comparison!.lines.map((line) => ({ lineItemId: line.id, supplierId: line.offers[0]!.supplierId, reason: "" }));
const award = (flow: Flow, allocations: unknown, user = flow.buyer) =>
  api.call(user, "POST", `/rfqs/${flow.rfqId}/award`, { allocations });

it("goes from intake to an approved award, and the pack holds the whole chain", async () => {
  const { flow } = await quoted();
  const read = await view(flow);
  expect(read.quotes).toHaveLength(3);
  expect(read.comparison).toBeNull();
  expect(read.quotes.every((row) => row.status === "DRAFT" && row.freight! > 0 && row.validUntil)).toBe(true);
  const priced = read.quotes.flatMap((row) => row.lines).filter((row) => row.unitPrice !== null);
  expect(priced.every((row) => row.sourceText.includes(String(row.unitPrice)))).toBe(true);
  // One simulated supplier leaves its last price open: missing, not zero.
  const open = read.quotes.flatMap((row) => row.lines).filter((row) => row.unitPrice === null);
  expect(open).toHaveLength(1);

  const current = await confirmAll(flow);
  const missing = current.comparison!.lines.flatMap((line) => line.offers).filter((row) => row.leftOut === "Price missing.");
  expect(missing).toMatchObject([{ unitPrice: null, landedCost: null, score: null }]);

  const explained = await f.ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/comparison/explain`);
  expect(explained.text).toContain("ranks 1");

  const submitted = await award(flow, best(current));
  expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
  const task = submitted.body.award;
  // Placeholder rule: a Super Admin approves awards, never the preparer.
  expect((await f.decide(flow.buyer, task.id)).status).toBe(403);
  expect((await f.decide(flow.admin, task.id)).status).toBe(403);
  await f.approve(flow.superAdmin, task.id);
  expect(await sql("SELECT status FROM rfqs WHERE id = $1", [flow.rfqId])).toEqual([{ status: "COMPLETED" }]);
  expect((await award(flow, best(current))).status).toBe(400);

  const zip = await JSZip.loadAsync(await evidencePack(flow.rfqId));
  const json = async (name: string) => JSON.parse(await zip.file(`${name}.json`)!.async("string"));
  expect((await json("approvals")).map((row: { scope: string }) => row.scope).sort()).toEqual([
    "AWARD", "ENQUIRY", "ENQUIRY", "ENQUIRY", "SHORTLIST",
  ]);
  expect(await json("approval_decisions")).toHaveLength(5);
  expect(await json("awards")).toHaveLength(1);
  expect(Object.keys(zip.files).filter((name) => name.endsWith("Quotation.xlsx"))).toHaveLength(3);
  const csv = await zip.file("audit.csv")!.async("string");
  for (const action of ["rfq.created", "enquiry.sent", "quote.confirmed", "approval.approved"]) expect(csv).toContain(action);

  const dashboard = await f.ok(flow.buyer, "GET", "/dashboard");
  expect(dashboard).toMatchObject({ cycle: { count: 1 }, responses: { sent: 3, answered: 3 }, cases: [] });
  expect((await f.ok(await makeUser(3), "GET", "/dashboard")).responses).toEqual({ sent: 0, answered: 0 });
});

it("enforces the award rules on the server", async () => {
  const { flow } = await quoted();
  expect((await award(flow, [])).status).toBe(400);
  const current = await confirmAll(flow);
  const picks = best(current);
  const [firstLine] = current.comparison!.lines;
  const runnerUp = firstLine!.offers.find((row) => row.rank === 2)!;

  // Not the best: needs a reason.
  const other = [{ ...picks[0]!, supplierId: runnerUp.supplierId }, picks[1]!];
  expect((await award(flow, other)).body.error.code).toBe("REASON_REQUIRED");
  // A line that could be awarded may not be left out silently.
  expect((await award(flow, [picks[0]])).body.error.code).toBe("AWARD_LINE_MISSING");
  expect((await award(await Promise.resolve(flow), picks, await makeUser(3))).status).toBeGreaterThanOrEqual(400);

  const submitted = await award(flow, [{ ...other[0]!, reason: "Known quality" }, other[1]]);
  expect(submitted.body.award.payload.allocations[0]).toMatchObject({ reason: "Known quality", best: { supplierName: firstLine!.offers[0]!.supplierName } });

  // A changed quote cancels the request.
  const quote = (await view(flow)).quotes.find((row) => row.supplierId === runnerUp.supplierId)!;
  const { currency, validUntil, deliveryTerms, paymentTerms, freight, taxes, exclusions, lines } = quote;
  await f.ok(flow.buyer, "PUT", `/rfqs/${flow.rfqId}/quotes/${quote.id}`, {
    currency, validUntil, deliveryTerms, paymentTerms, freight, taxes, exclusions,
    lines: lines.map((line) => ({ ...line, unitPrice: line.unitPrice && line.unitPrice * 2 })),
  });
  expect((await view(flow)).award).toMatchObject({ status: "CANCELLED" });
  expect((await f.decide(flow.superAdmin, submitted.body.award.id)).status).toBe(409);

  // Zero is refused, so it can never stand for a missing price.
  expect((await api.call(flow.buyer, "PUT", `/rfqs/${flow.rfqId}/quotes/${quote.id}`, {
    currency, validUntil, deliveryTerms, paymentTerms, freight, taxes, exclusions,
    lines: lines.map((line) => ({ ...line, unitPrice: 0 })),
  })).status).toBe(400);
});

it("a blocked supplier wins only with an approved exception", async () => {
  const { flow } = await quoted();
  const winner = best(await confirmAll(flow))[0]!;
  await sql("UPDATE supplier_certificates SET expiry_date = '2020-01-01' WHERE supplier_id = $1", [winner.supplierId]);
  const blocked = await award(flow, [winner]);
  expect(blocked.body.error).toMatchObject({ code: "OFFER_NOT_ALLOWED" });
  expect(blocked.body.error.message).toContain("ISO 9001 expired");

  for (const lineItemId of flow.lineIds) {
    const asked = await f.ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/exceptions/supplier`, {
      lineItemId, supplierId: winner.supplierId, reason: "Renewal is under way",
    });
    await f.approve(flow.superAdmin, asked.exceptions.find((row: { status: string }) => row.status === "PENDING").id);
  }
  const submitted = await award(flow, best(await view(flow)));
  expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
  // New rates do not change what was submitted.
  const shown = (await view(flow)).comparison;
  await f.ok(flow.admin, "POST", "/fx-rates", { currency: "USD", rate: 9, rateDate: "2026-02-01", source: "Test" });
  expect((await view(flow)).comparison).toEqual(shown);
  const own = submitted.body.award.payload.allocations.find((row: { supplierId: number }) => row.supplierId === winner.supplierId);
  expect(own.exceptionTaskId).toEqual(expect.any(Number));
});

it("only admins set exchange rates", async () => {
  const rate = { currency: "GBP", rate: 4.7, rateDate: "2026-01-02", source: "Test" };
  expect((await api.call(await makeUser(3), "POST", "/fx-rates", rate)).status).toBe(403);
  expect((await api.call(await makeUser(2), "POST", "/fx-rates", { ...rate, currency: "AED" })).status).toBe(400);
  expect((await api.call(await makeUser(2), "POST", "/fx-rates", { ...rate, source: "" })).status).toBe(400);
});
