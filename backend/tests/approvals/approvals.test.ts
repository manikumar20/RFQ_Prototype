import { afterAll, beforeAll, expect, it } from "vitest";
import { makeUser, sql, startApi } from "../setup/helpers.js";
import { makeFlow, makeSupplier, type Flow } from "../setup/flow.js";

const api = startApi();
const f = makeFlow(api.call);
let flow: Flow;
let good: number;
afterAll(() => api.close());

beforeAll(async () => {
  flow = await f.start(["4", "2"]);
  good = await makeSupplier("Good");
});

const submit = () => f.ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/shortlist/submit`);

it("lines without a supplier raise an escalation, which closes once one is added", async () => {
  expect((await f.view(flow)).escalations.map((row) => row.lineItemId)).toEqual(flow.lineIds);
  await f.addSupplier(flow, good, 0);
  await f.addSupplier(flow, good, 1);
  expect((await f.view(flow)).escalations).toEqual([]);
});

it("the escalation says so when the only supplier added is blocked", async () => {
  const other = await f.start();
  await f.addSupplier(other, await makeSupplier("Blocked only", { iso: "2020-01-01" }));
  const { escalations } = await f.view(other);
  expect(escalations).toHaveLength(1);
  expect(escalations[0]!.note).toContain("every supplier found is blocked");
});

it("a supplier with an expired mandatory certificate is blocked until an exception is approved", async () => {
  const expired = await makeSupplier("Expired", { iso: "2020-01-01" });
  await f.addSupplier(flow, expired);
  const row = (await f.view(flow)).eligibility.find((entry) => entry.supplierId === expired)!;
  expect(row).toMatchObject({
    result: "BLOCKED",
    reasons: [{ code: "CERTIFICATE_EXPIRED", message: "ISO 9001 expired on 2020-01-01." }],
  });
  const matchOf = async () =>
    (await sql("SELECT match_status FROM rfq_line_item_supplier_matches WHERE supplier_id = $1", [expired]))[0]!.match_status;
  expect(await matchOf()).not.toBe("SELECTED");

  const path = `/rfqs/${flow.rfqId}/line-items/${flow.lineIds[0]}/supplier-match/confirm`;
  expect(await api.call(flow.buyer, "POST", path, { supplierId: expired })).toMatchObject({
    status: 400,
    body: { error: { code: "SUPPLIER_BLOCKED" } },
  });
  expect(
    (await api.call(flow.buyer, "PUT", `/rfqs/${flow.rfqId}/supplier-selection`, {
      supplierId: expired, lineItemIds: [flow.lineIds[0]], selected: true,
    })).status,
  ).toBe(400);

  const ask = { lineItemId: flow.lineIds[0], supplierId: expired, reason: "Only source" };
  const { exceptions } = await f.ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/exceptions/supplier`, ask);
  // The placeholder rule asks for a Super Admin.
  expect((await f.decide(flow.admin, exceptions[0].id)).body.error.code).toBe("NOT_AN_APPROVER");
  expect(await matchOf()).not.toBe("SELECTED");
  await f.approve(flow.superAdmin, exceptions[0].id);
  expect(await matchOf()).toBe("SELECTED");

  // The exception was for the certificate. A new reason to block is not covered.
  await sql("UPDATE suppliers SET approval_status = 'BLOCKED' WHERE id = $1", [expired]);
  await f.ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/sourcing/check`);
  expect(await matchOf()).not.toBe("SELECTED");
  expect((await api.call(flow.buyer, "POST", path, { supplierId: expired })).status).toBe(400);
});

it("nobody can approve without the authority, or approve their own work", async () => {
  const { shortlist } = await submit();
  const id = shortlist.task.id;
  expect(shortlist.task).toMatchObject({ status: "PENDING", approverRole: 2, policyVersion: 1 });
  expect((await f.decide(await makeUser(3), id)).body.error.code).toBe("NOT_AN_APPROVER");
  expect((await api.call(null, "POST", `/approvals/${id}/decision`, { decision: "APPROVED" })).status).toBe(401);
  expect((await f.decide(flow.buyer, id)).status).toBe(403);
  // A token that still says Admin after the role was taken away.
  const demoted = await makeUser(2);
  await sql("UPDATE auth_users SET role = 3 WHERE id = $1", [demoted.sub]);
  expect((await f.decide(demoted, id)).body.error.code).toBe("NOT_AN_APPROVER");
  // An admin who chose a supplier helped to prepare the list.
  await f.ok(flow.superAdmin, "PUT", `/rfqs/${flow.rfqId}/supplier-selection`, {
    supplierId: good, lineItemIds: [flow.lineIds[1]], selected: false,
  });
  await f.ok(flow.superAdmin, "PUT", `/rfqs/${flow.rfqId}/supplier-selection`, {
    supplierId: good, lineItemIds: [flow.lineIds[1]], selected: true,
  });
  const again = await submit();
  expect((await f.decide(flow.superAdmin, again.shortlist.task.id)).body.error.code).toBe("SELF_APPROVAL");
  expect((await api.call(flow.superAdmin, "GET", "/approvals")).body.items).toEqual([]);
  expect((await api.call(flow.admin, "GET", "/approvals/counts")).body.approvals).toBe(1);
  expect(await sql("SELECT id FROM approval_decisions WHERE task_id = $1", [again.shortlist.task.id])).toEqual([]);
});

it("rejecting needs a reason", async () => {
  const { shortlist } = await f.view(flow);
  expect((await f.decide(flow.admin, shortlist.task!.id, "REJECTED")).status).toBe(400);
  expect((await f.decide(flow.admin, shortlist.task!.id, "REJECTED", "Add one more supplier")).body).toMatchObject({
    status: "REJECTED",
    reason: "Add one more supplier",
  });
  expect((await f.decide(flow.admin, shortlist.task!.id)).body.error.code).toBe("APPROVAL_NOT_PENDING");
});

it("a change after submitting cancels the request, and a change after approval cancels the approval", async () => {
  const first = (await submit()).shortlist.task;
  // Changed behind the app's back, so the decision itself has to notice.
  await sql("UPDATE rfq_line_items SET quantity = '5' WHERE id = $1", [flow.lineIds[0]]);
  expect(await f.decide(flow.admin, first.id)).toMatchObject({
    status: 409,
    body: { error: { code: "APPROVAL_CHANGED" } },
  });
  expect((await f.view(flow)).shortlist.task).toMatchObject({ id: first.id, status: "CANCELLED" });

  await f.approveShortlist(flow);
  expect((await f.view(flow)).shortlist.approved).toBe(true);
  const other = await makeSupplier("Other");
  await f.addSupplier(flow, other);
  expect((await f.view(flow)).shortlist).toMatchObject({ approved: false, task: { status: "CANCELLED" } });
  expect(await api.call(flow.buyer, "POST", `/rfqs/${flow.rfqId}/enquiries`)).toMatchObject({
    status: 409,
    body: { error: { code: "SHORTLIST_NOT_APPROVED" } },
  });
});

it("an approved supplier whose certificate runs out is caught when enquiries are prepared", async () => {
  await f.approveShortlist(flow);
  await sql("UPDATE supplier_certificates SET expiry_date = '2021-01-01' WHERE supplier_id = $1", [good]);
  expect((await api.call(flow.buyer, "POST", `/rfqs/${flow.rfqId}/enquiries`)).body.error.code).toBe("SHORTLIST_NOT_APPROVED");
  await sql("UPDATE supplier_certificates SET expiry_date = '2099-01-01' WHERE supplier_id = $1", [good]);
});

it("every decision is logged with its rule version and cannot be changed", async () => {
  const rows = await sql("SELECT decision, decided_by_email, policy_version, payload_hash FROM approval_decisions");
  expect(rows.length).toBeGreaterThan(3);
  expect(rows.every((row) => row.policy_version === 1 && row.payload_hash && row.decided_by_email)).toBe(true);
  await expect(sql("UPDATE approval_decisions SET decision = 'APPROVED'")).rejects.toThrow(/append-only/);
  await expect(sql("DELETE FROM approval_decisions")).rejects.toThrow(/append-only/);
});

it("changing a rule makes a new version; only a Super Admin may, and no rule means no approval", async () => {
  const { items } = (await api.call(flow.superAdmin, "GET", "/approvals/policies")).body;
  const rule = items.find((row: { scope: string }) => row.scope === "SHORTLIST");
  const input = { policyKey: rule.policyKey, scope: "SHORTLIST", approverUserId: flow.superAdmin.sub };
  expect((await api.call(flow.admin, "PUT", "/approvals/policies", input)).status).toBe(403);
  await f.ok(flow.superAdmin, "PUT", "/approvals/policies", input);
  expect(await sql("SELECT version, is_active FROM approval_policies WHERE policy_key = $1 ORDER BY version", [rule.policyKey])).toEqual([
    { version: 1, is_active: false },
    { version: 2, is_active: true },
  ]);
  expect((await api.call(flow.superAdmin, "PUT", "/approvals/policies", { scope: "SHORTLIST", approverRole: 3 })).body.error.code).toBe("RULE_OVERLAP");
  await f.ok(flow.superAdmin, "DELETE", `/approvals/policies/${rule.policyKey}`);
  await f.addSupplier(flow, good);
  expect((await api.call(flow.buyer, "POST", `/rfqs/${flow.rfqId}/shortlist/submit`)).body.error.code).toBe("APPROVAL_RULE_MISSING");
});
