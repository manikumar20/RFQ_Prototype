import { env } from "../src/config/env.js";
import { getPool } from "../src/db/_shared/index.js";
import { insertFxRate, listFxRates } from "../src/db/quotes/quoteDb.js";
import { upsertMicrosoftAccount } from "../src/db/mail/mailDb.js";
import { decideApproval } from "../src/services/approvals/decisionService.js";
import { ingestInboxForUser } from "../src/services/mail/mailPoller.js";
import { submitAward } from "../src/services/quotes/awardService.js";
import { compareQuotes } from "../src/services/quotes/comparison.js";
import { confirmQuote, getQuotesView, loadCompareInput } from "../src/services/quotes/quoteService.js";
import {
  addLineItem,
  addRfqLineSupplierMatch,
  assignRfqToUser,
  createRfqForm,
  createRfqSupplierEnquiries,
  getRfqForUser,
  getSourcing,
  getSpecReview,
  sendRfqSupplierEnquiries,
  setRfqEnquiryTerms,
  startRfqProductMatching,
  submitRfqEnquiries,
  submitRfqShortlist,
  verifyRfqFields,
} from "../src/services/rfq/rfqService.js";
import type { AuthUser } from "../src/types/auth.js";

/**
 * Sample RFQs at every stage, so each screen can be shown without doing the
 * steps before it. They go through the real services, so approvals and the
 * audit trail are complete. Existing sample RFQs are kept.
 */

const STAGES = ["REVIEW", "SHORTLIST", "SEND", "QUOTES", "COMPARE", "AWARD", "DONE"] as const;
type Stage = (typeof STAGES)[number];

/** number, customer, stage, days since it came in, days until it closes */
const CASES: [string, string, Stage, number, number][] = [
  ["DEMO-1001", "Desert Energy (Demo)", "REVIEW", 1, 12],
  ["DEMO-1002", "Falcon Petroleum (Demo)", "SHORTLIST", 3, 6],
  ["DEMO-1003", "Delta Water Authority (Demo)", "SEND", 4, 9],
  ["DEMO-1004", "Northern Steel Works (Demo)", "QUOTES", 9, 2],
  ["DEMO-1005", "Falcon Petroleum (Demo)", "COMPARE", 11, 3],
  ["DEMO-1006", "Desert Energy (Demo)", "AWARD", 14, -1],
  ["DEMO-1007", "Delta Water Authority (Demo)", "DONE", 12, -2],
];

const LINES = [
  ["Ball Valve Full Bore 2in 600#", "Cameron", "T31-2-600-RF", "4"],
  ["Gate Valve 4in 300# Flanged", "Velan", "F10-3054C-02TY", "2"],
] as const;

const SUPPLIERS = ["Gulf Valve Traders (Demo)", "Orbit Flow Controls (Demo)", "Dammam Fasteners (Demo)"];
/** Shows as blocked, to demonstrate an exception. */
const EXPIRED_SUPPLIER = "Emirates Automation Parts (Demo)";

const DEMO_RATES = [["USD", 3.6725], ["EUR", 4], ["GBP", 4.7]] as const;

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const waitUntil = async (check: () => Promise<boolean>, what: string) => {
  for (let tries = 0; tries < 300; tries += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out: ${what}`);
};

const demoUser = async (email: string): Promise<AuthUser> => {
  const { rows } = await getPool().query("SELECT id, email, name, role FROM auth_users WHERE email = $1", [email]);
  if (!rows[0]) throw new Error(`${email} is missing. Run db:seed first.`);
  const { id, ...user } = rows[0];
  return { sub: id, ...user } as AuthUser;
};

const prepareSuppliers = async () => {
  for (const name of [...SUPPLIERS, EXPIRED_SUPPLIER]) {
    await getPool().query(
      `WITH s AS (
         UPDATE suppliers SET approval_status = 'APPROVED' WHERE name = $1
           AND NOT EXISTS (SELECT 1 FROM supplier_certificates c WHERE c.supplier_id = suppliers.id)
         RETURNING id)
       INSERT INTO supplier_certificates (supplier_id, certificate_type, expiry_date)
       SELECT id, 'ISO 9001', $2 FROM s`,
      [name, name === EXPIRED_SUPPLIER ? day(-40) : day(400)],
    );
  }
  const { rows } = await getPool().query<{ id: number; name: string }>(
    "SELECT id, name FROM suppliers WHERE name = ANY($1)",
    [[...SUPPLIERS, EXPIRED_SUPPLIER]],
  );
  return new Map(rows.map((row) => [row.name, row.id]));
};

export const createDemoCases = async (): Promise<string[]> => {
  if (env.mailMode === "live") {
    throw new Error("The sample RFQs send enquiries. Set MAIL_MODE=mock while adding them.");
  }
  const [boss, admin, buyer] = [
    await demoUser("superadmin@demo.example"),
    await demoUser("admin@demo.example"),
    await demoUser("user@demo.example"),
  ];
  const suppliers = await prepareSuppliers();
  const known = await listFxRates();
  for (const [currency, rate] of DEMO_RATES) {
    if (known.some((row) => row.currency === currency)) continue;
    await insertFxRate({ currency, rate, rateDate: day(0), source: "Demo rate, not a real one" }, boss.sub);
  }
  await getPool().query("SELECT 1 FROM user_microsoft_accounts WHERE user_id = $1", [buyer.sub]).then(async ({ rowCount }) => {
    if (rowCount) return;
    // Simulated mailbox: nothing leaves the app.
    await upsertMicrosoftAccount({
      userId: buyer.sub, microsoftId: `mock-${buyer.sub}`, email: buyer.email, displayName: buyer.name,
      accessToken: `mock-${buyer.sub}`, refreshToken: `mock-${buyer.sub}`, tokenExpiresAt: "2099-01-01T00:00:00Z",
    });
  });

  const build = async (number: string, customer: string, stage: Stage, closesIn: number) => {
    const reached = (wanted: Stage) => STAGES.indexOf(stage) >= STAGES.indexOf(wanted);
    const { rfq } = await createRfqForm(
      {
        customerRfqNumber: number, customer, companyName: customer, deliveryAddress: "", receivedDate: day(0),
        closingDate: day(closesIn), closingTime: "", deliveryDate: day(60), docNumber: "",
        buyerEmail: "buyer@customer.example", deliveryLocation: "Ruwais",
      },
      admin,
    );
    await assignRfqToUser(rfq.id, buyer.sub, admin.sub);
    for (const [index, [description, name, partNumber, quantity]] of LINES.entries()) {
      await addLineItem(
        rfq.id,
        {
          customerItemNumber: String((index + 1) * 10), description, productName: description,
          manufacturers: [{ name, partNumber }], manufacturer: name, partNumber, quantity,
          unitOfMeasure: "PCS", currency: "", technicalSpecification: "",
        },
        buyer,
      );
    }
    if (!reached("SHORTLIST")) return;

    const review = await getSpecReview(rfq.id, buyer);
    await verifyRfqFields(
      rfq.id,
      review.lines.flatMap((line) =>
        line.fields.filter((field) => field.value).map((field) => ({ lineItemId: line.lineItemId, key: field.key, value: field.value! })),
      ),
      buyer,
    );
    await startRfqProductMatching(rfq.id, buyer);
    const detail = () => getRfqForUser(rfq.id, buyer);
    await waitUntil(async () => (await detail()).productMatchingStatus === "COMPLETED", "product matching");
    for (const line of (await detail()).lineItems) {
      for (const name of [...SUPPLIERS, ...(stage === "SHORTLIST" ? [EXPIRED_SUPPLIER] : [])]) {
        const id = suppliers.get(name);
        const match = line.supplierMatches?.find((row) => row.supplierId === id);
        if (id && !match) await addRfqLineSupplierMatch(rfq.id, line.id, id, buyer);
      }
    }
    const approve = async (user: AuthUser, taskId: number) => decideApproval(taskId, { decision: "APPROVED", reason: "" }, user);
    const { shortlist } = await submitRfqShortlist(rfq.id, undefined, buyer);
    if (!reached("SEND")) return;

    await approve(admin, shortlist.task!.id);
    await createRfqSupplierEnquiries(rfq.id, buyer);
    const enquiryIds = (await getSourcing(rfq.id, undefined, buyer)).enquiries.map((row) => row.enquiryId);
    await setRfqEnquiryTerms(
      rfq.id,
      {
        enquiryIds,
        deadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        terms: { deliveryTerms: "DAP Ruwais", paymentTerms: "30 days", quoteValidityDays: 30, notes: "" },
      },
      buyer,
    );
    for (const { task } of (await submitRfqEnquiries(rfq.id, enquiryIds, buyer)).enquiries) await approve(admin, task!.id);
    if (!reached("QUOTES")) return;

    await sendRfqSupplierEnquiries(rfq.id, buyer, enquiryIds);
    await waitUntil(
      async () => (await getSourcing(rfq.id, undefined, buyer)).enquiries.every((row) => row.delivery?.status === "SENT"),
      "sending",
    );
    await ingestInboxForUser(buyer.sub);
    if (!reached("COMPARE")) return;

    for (const quote of (await getQuotesView(rfq.id)).quotes) {
      await confirmQuote(rfq.id, quote.id, { ...quote, lines: quote.lines.map((line) => ({ ...line, compliant: true })) }, buyer);
    }
    if (!reached("AWARD")) return;

    const comparison = compareQuotes((await loadCompareInput(rfq.id)).input);
    const task = await submitAward(
      rfq.id,
      comparison.lines
        .filter((line) => line.offers[0]?.rank === 1)
        .map((line) => ({ lineItemId: line.id, supplierId: line.offers[0]!.supplierId, reason: "" })),
      buyer,
    );
    if (reached("DONE")) await approve(boss, task.id);
  };

  const made: string[] = [];
  for (const [number, customer, stage, age, closesIn] of CASES) {
    const { rows } = await getPool().query("SELECT id FROM rfqs WHERE customer_rfq_number = $1", [number]);
    if (rows[0]) continue;
    await build(number, customer, stage, closesIn);
    // So the dashboard has ages to show.
    await getPool().query(
      "UPDATE rfqs SET created_at = NOW() - $2 * INTERVAL '1 day', received_date = CURRENT_DATE - $2::int WHERE customer_rfq_number = $1",
      [number, age],
    );
    made.push(number);
  }
  return made;
};
