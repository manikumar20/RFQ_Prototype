import { expect, vi } from "vitest";
import type { AuthUser } from "../../src/types/auth.js";
import type { SourcingView } from "../../src/types/sourcing.js";
import type { SpecReview } from "../../src/types/evidence.js";
import { upsertMicrosoftAccount } from "../../src/db/mail/mailDb.js";
import { makeUser, sql, type Reply } from "./helpers.js";

type Call = (user: AuthUser | null, method: string, path: string, body?: unknown) => Promise<Reply>;

let counter = 0;

export const makeSupplier = async (
  name: string,
  input: { approval?: string; iso?: string | null; email?: string } = {},
): Promise<number> => {
  counter += 1;
  const [row] = await sql<{ id: number }>(
    `INSERT INTO suppliers (name, supplier_type, email, approval_status)
     VALUES ($1, 'LOCAL', $2, $3) RETURNING id`,
    [`${name} ${counter}`, input.email ?? `sales@supplier${counter}.example`, input.approval ?? "APPROVED"],
  );
  if (input.iso !== null) {
    await sql(
      "INSERT INTO supplier_certificates (supplier_id, certificate_type, expiry_date) VALUES ($1, 'ISO 9001', $2)",
      [row!.id, input.iso ?? "2099-01-01"],
    );
  }
  return row!.id;
};

export type Flow = {
  rfqId: number;
  lineIds: number[];
  buyer: AuthUser;
  admin: AuthUser;
  superAdmin: AuthUser;
};

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
export const TERMS = {
  deliveryTerms: "DAP Ruwais",
  paymentTerms: "30 days",
  quoteValidityDays: 60,
  notes: "",
};

/** Calls the app the way the screens do, and fails on an unexpected status. */
export const makeFlow = (call: Call) => {
  const ok = async (user: AuthUser, method: string, path: string, body?: unknown) => {
    const reply = await call(user, method, path, body);
    expect(reply.status, JSON.stringify(reply.body)).toBeLessThan(300);
    return reply.body;
  };

  /** A manual RFQ with typed lines, verified and in sourcing. */
  const start = async (quantities = ["4"]): Promise<Flow> => {
    counter += 1;
    const [superAdmin, admin, buyer] = [await makeUser(1), await makeUser(2), await makeUser(3)];
    const rfqId = (
      await ok(admin, "POST", "/rfqs", {
        customerRfqNumber: `FLOW-${counter}`,
        customer: "Customer",
        deliveryLocation: "Ruwais",
      })
    ).id as number;
    await ok(admin, "POST", `/rfqs/${rfqId}/assign`, { assignedUserId: buyer.sub });
    const lineIds: number[] = [];
    for (const [index, quantity] of quantities.entries()) {
      const line = await ok(buyer, "POST", `/rfqs/${rfqId}/line-items`, {
        description: `Item ${index + 1}`,
        productName: `Item ${index + 1}`,
        quantity,
        unitOfMeasure: "PCS",
      });
      lineIds.push(line.id);
    }
    await verifyAll({ rfqId, buyer } as Flow);
    await ok(buyer, "POST", `/rfqs/${rfqId}/product-match/start`);
    await vi.waitFor(
      async () => {
        const [row] = await sql("SELECT product_matching_status FROM rfqs WHERE id = $1", [rfqId]);
        if (row!.product_matching_status !== "COMPLETED") throw new Error("Still matching");
      },
      { timeout: 10_000, interval: 25 },
    );
    return { rfqId, lineIds, buyer, admin, superAdmin };
  };

  const verifyAll = async ({ rfqId, buyer }: Flow) => {
    const review = (await ok(buyer, "GET", `/rfqs/${rfqId}/spec-review`)) as SpecReview;
    const fields = review.lines.flatMap((line) =>
      line.fields
        .filter((field) => field.value)
        .map((field) => ({ lineItemId: line.lineItemId, key: field.key, value: field.value })),
    );
    await ok(buyer, "POST", `/rfqs/${rfqId}/spec-review/verify`, { fields });
  };

  const addSupplier = (flow: Flow, supplierId: number, lineIndex = 0) =>
    ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/line-items/${flow.lineIds[lineIndex]}/supplier-match`, {
      supplierId,
    });
  const view = (flow: Flow): Promise<SourcingView> =>
    ok(flow.buyer, "GET", `/rfqs/${flow.rfqId}/sourcing`);
  const decide = (user: AuthUser, taskId: number, decision = "APPROVED", reason = "") =>
    call(user, "POST", `/approvals/${taskId}/decision`, { decision, reason });
  const approve = async (user: AuthUser, taskId: number) => {
    const reply = await decide(user, taskId);
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    return reply.body;
  };

  const approveShortlist = async (flow: Flow) => {
    const { shortlist } = (await ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/shortlist/submit`)) as SourcingView;
    await approve(flow.admin, shortlist.task!.id);
  };
  /** Shortlist approved, enquiries prepared with deadline and terms. */
  const prepare = async (flow: Flow, deadline = inDays(7)) => {
    await approveShortlist(flow);
    await ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/enquiries`);
    const enquiryIds = (await view(flow)).enquiries.map((row) => row.enquiryId);
    await ok(flow.buyer, "PUT", `/rfqs/${flow.rfqId}/enquiries/terms`, {
      enquiryIds,
      deadline,
      terms: TERMS,
    });
    return enquiryIds;
  };
  const submitEnquiries = (flow: Flow, enquiryIds: number[]): Promise<SourcingView> =>
    ok(flow.buyer, "POST", `/rfqs/${flow.rfqId}/enquiries/submit`, { enquiryIds });
  /** Every enquiry approved and ready to send. */
  const approveEnquiries = async (flow: Flow, deadline?: string) => {
    const enquiryIds = await prepare(flow, deadline);
    for (const { task } of (await submitEnquiries(flow, enquiryIds)).enquiries) {
      await approve(flow.admin, task!.id);
    }
    return enquiryIds;
  };
  const connectMail = (user: AuthUser) =>
    upsertMicrosoftAccount({
      userId: user.sub,
      microsoftId: `ms-${user.sub}`,
      email: user.email,
      displayName: user.name,
      accessToken: `mock-${user.sub}`,
      refreshToken: `mock-${user.sub}`,
      tokenExpiresAt: "2099-01-01T00:00:00Z",
    });
  const send = (flow: Flow, enquiryIds: number[]) =>
    call(flow.buyer, "POST", `/rfqs/${flow.rfqId}/enquiries/send`, { enquiryIds });

  return {
    ok, start, addSupplier, view, decide, approve, approveShortlist, prepare,
    submitEnquiries, approveEnquiries, connectMail, send,
  };
};
