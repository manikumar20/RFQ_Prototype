import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { processOutbox } from "../../src/services/mail/outboxWorker.js";
import { makeFlow, makeSupplier, TERMS, type Flow } from "../setup/flow.js";
import { sql, startApi } from "../setup/helpers.js";
import { mailbox } from "../setup/mailbox.js";

vi.mock("../../src/services/external/mockMail.js", async (original) =>
  (await import("../setup/mailbox.js")).mailboxMock(original as never),
);

const api = startApi();
const f = makeFlow(api.call);
afterAll(() => api.close());
beforeEach(() => {
  mailbox.sendFaults = [];
  mailbox.searchFails = false;
  mailbox.sendAttempts = 0;
});

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

const twoSuppliers = async () => {
  const flow = await f.start();
  await f.addSupplier(flow, await makeSupplier("One"));
  await f.addSupplier(flow, await makeSupplier("Two"));
  await f.connectMail(flow.buyer);
  return flow;
};
const oneSupplier = async () => {
  const flow = await f.start();
  await f.addSupplier(flow, await makeSupplier("Single"));
  await f.connectMail(flow.buyer);
  return flow;
};

const actions = (flow: Flow) =>
  sql<{ status: string; attempts: number }>(
    "SELECT status, attempts FROM outbox_actions WHERE rfq_id = $1 ORDER BY id",
    [flow.rfqId],
  );
/** Emails that really left, per address. */
const emails = async (flow: Flow) =>
  (
    await sql<{ to_email: string; n: number }>(
      `SELECT to_email, COUNT(*)::int AS n FROM mock_mail_outbox
       WHERE user_id = $1 GROUP BY to_email ORDER BY 1`,
      [flow.buyer.sub],
    )
  ).map((row) => row.n);
/** Waits for the run that Send started. */
const idle = (flow: Flow) =>
  vi.waitFor(async () => {
    const rows = await actions(flow);
    if (rows.some((row) => row.status === "SENDING" || (row.status === "QUEUED" && !row.attempts))) {
      throw new Error("Still sending");
    }
  }, { timeout: 10_000, interval: 20 });
/** Lets the waiting time pass and runs the worker. */
const nextTry = async (flow: Flow) => {
  await sql("UPDATE outbox_actions SET next_attempt_at = NOW() WHERE rfq_id = $1", [flow.rfqId]);
  await processOutbox();
};
const statusOf = async (flow: Flow) =>
  (await sql<{ status: string }>("SELECT status FROM rfqs WHERE id = $1", [flow.rfqId]))[0]!.status;

describe("enquiry versions", () => {
  it("nothing can be prepared, submitted or sent out of order", async () => {
    const flow = await twoSuppliers();
    const post = (path: string, body?: unknown) =>
      api.call(flow.buyer, "POST", `/rfqs/${flow.rfqId}/enquiries${path}`, body);
    expect((await post("")).body.error.code).toBe("SHORTLIST_NOT_APPROVED");
    await f.approveShortlist(flow);
    await f.ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/enquiries`);
    const enquiryIds = (await f.view(flow)).enquiries.map((row) => row.enquiryId);
    expect(enquiryIds).toHaveLength(2);
    expect((await post("/submit", { enquiryIds })).body.error.code).toBe("ENQUIRY_DEADLINE_REQUIRED");
    expect((await post("/send", { enquiryIds })).body.error.code).toBe("ENQUIRY_NOT_APPROVED");
    await f.ok(flow.buyer, "PUT", `/rfqs/${flow.rfqId}/enquiries/terms`, { enquiryIds, deadline: inDays(7), terms: TERMS });
    const { enquiries } = await f.submitEnquiries(flow, enquiryIds);
    // Still waiting, then only one of the two approved: neither is sent.
    expect((await post("/send", { enquiryIds })).body.error.code).toBe("ENQUIRY_NOT_APPROVED");
    await f.approve(flow.admin, enquiries[0]!.task!.id);
    expect((await post("/send", { enquiryIds })).body.error.code).toBe("ENQUIRY_NOT_APPROVED");
    await f.decide(flow.admin, enquiries[1]!.task!.id, "REJECTED", "Wrong terms");
    expect((await post("/send", { enquiryIds })).body.error.code).toBe("ENQUIRY_NOT_APPROVED");
    expect(await actions(flow)).toEqual([]);
    expect(mailbox.sendAttempts).toBe(0);
  });

  it("editing an approved enquiry makes a new version in pending approval, and the old approval no longer sends", async () => {
    const flow = await oneSupplier();
    const enquiryIds = await f.approveEnquiries(flow);
    const old = (await f.view(flow)).enquiries[0]!;
    expect(old).toMatchObject({ current: { version: 1, status: "APPROVED" }, task: { status: "APPROVED" } });
    await f.ok(flow.buyer, "PUT", `/rfqs/${flow.rfqId}/enquiries/terms`, {
      enquiryIds, deadline: old.current.deadline, terms: { ...TERMS, paymentTerms: "60 days" },
    });
    const now = (await f.view(flow)).enquiries[0]!;
    expect(now).toMatchObject({
      current: { version: 2, status: "PENDING_APPROVAL" },
      task: { status: "PENDING" },
      versionCount: 2,
    });
    expect(await sql("SELECT status FROM approval_tasks WHERE id = $1", [old.task!.id])).toEqual([{ status: "CANCELLED" }]);
    expect((await f.send(flow, enquiryIds)).body.error.code).toBe("ENQUIRY_NOT_APPROVED");
    expect((await f.decide(flow.admin, old.task!.id)).body.error.code).toBe("APPROVAL_NOT_PENDING");
    expect(mailbox.sendAttempts).toBe(0);
    // Not even the database accepts a change to a locked version.
    await expect(sql("UPDATE rfq_enquiry_versions SET terms = '{}' WHERE id = $1", [old.current.id])).rejects.toThrow();
  });

  it("changing a quantity cancels the enquiry's approval", async () => {
    const flow = await oneSupplier();
    const enquiryIds = await f.approveEnquiries(flow);
    await sql("UPDATE rfq_line_items SET quantity = '99' WHERE id = $1", [flow.lineIds[0]]);
    expect((await f.send(flow, enquiryIds)).status).toBe(409);
    expect(await actions(flow)).toEqual([]);
  });
});

describe("the outbox", () => {
  it("sends one email per supplier however often Send is pressed", async () => {
    const flow = await twoSuppliers();
    const enquiryIds = await f.approveEnquiries(flow);
    await Promise.all([1, 2, 3].map(() => f.send(flow, enquiryIds)));
    await Promise.all([processOutbox(), processOutbox()]);
    await idle(flow);
    await f.send(flow, enquiryIds);
    await nextTry(flow);
    expect(await emails(flow)).toEqual([1, 1]);
    expect(await statusOf(flow)).toBe("WAITING_FOR_QUOTES");
    const sent = await sql("SELECT external_id, receipt FROM outbox_actions WHERE rfq_id = $1", [flow.rfqId]);
    expect(sent.every((row) => row.external_id && row.receipt)).toBe(true);
  });

  it.each([
    ["refused by the server", ["REFUSED"], 2],
    ["lost before it left", ["LOST_BEFORE"], 2],
    ["sent, but the answer was lost", ["LOST_AFTER"], 1],
  ] as const)("%s: a retry gives exactly one email per supplier", async (_name, faults, sends) => {
    const flow = await oneSupplier();
    const enquiryIds = await f.approveEnquiries(flow);
    mailbox.sendFaults = [...faults];
    await f.send(flow, enquiryIds);
    await idle(flow);
    expect((await actions(flow))[0]!.status).not.toBe("SENT");
    expect(await statusOf(flow)).toBe("SUPPLIER_ENQUIRY");
    await nextTry(flow);
    expect(await actions(flow)).toEqual([{ status: "SENT", attempts: 2 }]);
    expect(await emails(flow)).toEqual([1]);
    expect(mailbox.sendAttempts).toBe(sends);
  });

  it("does not send again while it cannot tell whether the first email went out", async () => {
    const flow = await oneSupplier();
    const enquiryIds = await f.approveEnquiries(flow);
    mailbox.sendFaults = ["LOST_AFTER"];
    mailbox.searchFails = true;
    await f.send(flow, enquiryIds);
    await idle(flow);
    for (let round = 0; round < 6; round += 1) await nextTry(flow);
    expect(mailbox.sendAttempts).toBe(1);
    expect((await actions(flow))[0]!.status).toBe("UNKNOWN");
    // An enquiry in this state cannot be edited either.
    expect(
      (await api.call(flow.buyer, "PUT", `/rfqs/${flow.rfqId}/enquiries/terms`, { enquiryIds, deadline: inDays(9), terms: TERMS })).body.error.code,
    ).toBe("ENQUIRY_SENDING");
    mailbox.searchFails = false;
    await f.send(flow, enquiryIds);
    await idle(flow);
    await nextTry(flow);
    expect((await actions(flow))[0]!.status).toBe("SENT");
    expect(await emails(flow)).toEqual([1]);
  });

  it("a worker that died while sending is picked up without a second email", async () => {
    const flow = await oneSupplier();
    const enquiryIds = await f.approveEnquiries(flow);
    await f.send(flow, enquiryIds);
    await idle(flow);
    await sql("UPDATE outbox_actions SET status = 'SENDING', started_at = NOW() WHERE rfq_id = $1", [flow.rfqId]);
    await processOutbox();
    expect((await actions(flow))[0]!.status).toBe("SENDING");
    await sql("UPDATE outbox_actions SET started_at = NOW() - INTERVAL '1 hour' WHERE rfq_id = $1", [flow.rfqId]);
    await processOutbox();
    expect((await actions(flow))[0]!.status).toBe("SENT");
    expect(await emails(flow)).toEqual([1]);
  });

  it("stops after the last try and can be retried by hand", async () => {
    const flow = await oneSupplier();
    const enquiryIds = await f.approveEnquiries(flow);
    mailbox.sendFaults = Array(4).fill("REFUSED");
    await f.send(flow, enquiryIds);
    await idle(flow);
    for (let round = 0; round < 6; round += 1) await nextTry(flow);
    expect(await actions(flow)).toEqual([{ status: "FAILED", attempts: 4 }]);
    expect(mailbox.sendAttempts).toBe(4);
    expect((await f.view(flow)).enquiries[0]!.delivery).toMatchObject({ status: "FAILED", lastError: "Too many requests." });
    await f.send(flow, enquiryIds);
    await idle(flow);
    await nextTry(flow);
    expect((await actions(flow))[0]!.status).toBe("SENT");
    expect(await emails(flow)).toEqual([1]);
  });

  it("cancelling the RFQ stops what is queued, also after an unclear result", async () => {
    for (const fault of ["REFUSED", "LOST_BEFORE"] as const) {
      const flow = await oneSupplier();
      const enquiryIds = await f.approveEnquiries(flow);
      mailbox.sendFaults = [fault];
      await f.send(flow, enquiryIds);
      await idle(flow);
      await f.ok(flow.admin, "POST", `/rfqs/${flow.rfqId}/outcome`, { status: "CLOSED" });
      await nextTry(flow);
      expect((await actions(flow))[0]!.status).toBe("CANCELLED");
      expect(await emails(flow)).toEqual([]);
      expect((await f.send(flow, enquiryIds)).status).toBeGreaterThanOrEqual(400);
    }
  });

  it("checks the approval again right before sending", async () => {
    const flow = await oneSupplier();
    const enquiryIds = await f.approveEnquiries(flow);
    mailbox.sendFaults = ["REFUSED"];
    await f.send(flow, enquiryIds);
    await idle(flow);
    await sql("UPDATE suppliers SET approval_status = 'BLOCKED' WHERE id IN (SELECT supplier_id FROM rfq_supplier_enquiries WHERE rfq_id = $1)", [flow.rfqId]);
    await nextTry(flow);
    expect((await actions(flow))[0]!.status).toBe("CANCELLED");
    expect(await emails(flow)).toEqual([]);
  });

  it("the database itself refuses an outbox entry without an approval", async () => {
    await expect(
      sql(`INSERT INTO outbox_actions (action_type, rfq_id, enquiry_id, enquiry_version_id, approval_task_id, payload_hash, idempotency_key, max_attempts)
           VALUES ('SEND_ENQUIRY', 1, 1, 1, NULL, 'x', 'x', 1)`),
    ).rejects.toThrow();
  });
});
