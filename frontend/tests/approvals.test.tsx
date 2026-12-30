import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { AuthContext } from "@/auth/authContext";
import { EnquirySteps } from "@/components/rfq/EnquirySteps";
import { EnquiryStatusRow } from "@/components/rfq/EnquiryStatusRow";
import { SupplierCheck, supplierCheckOf } from "@/components/rfq/SupplierCheck";
import type { UserRole } from "@/constants/roles";
import { ApprovalsPage } from "@/pages/approvals/ApprovalsPage";
import { ReplyTriagePage } from "@/pages/replies/ReplyTriagePage";
import type { ApprovalTask, EnquiryState, SourcingView, TriageItem } from "@/types/approvals";

const task = (patch: Partial<ApprovalTask> = {}): ApprovalTask => ({
  id: 5,
  rfqId: 1,
  rfqInternalId: "RFQ-1",
  scope: "EXCEPTION",
  title: "Use blocked supplier Acme",
  payload: {
    kind: "SUPPLIER", lineItemId: 1, supplierId: 7, supplierName: "Acme", item: "10", description: "Valve",
    blockedBecause: ["ISO 9001 expired on 2020-01-01."], justification: "Only source",
  },
  policyVersion: 1,
  approverRole: 2,
  approverUserId: null,
  approverUserName: "",
  requestedByName: "Buyer",
  preparerIds: [3],
  dueAt: "2099-01-01T00:00:00Z",
  status: "PENDING",
  decidedByName: "",
  decidedAt: null,
  reason: "",
  createdAt: "2027-01-01T00:00:00Z",
  ...patch,
});

const show = (element: ReactElement, user: { id: number; role: UserRole } = { id: 2, role: 2 }) =>
  render(
    <AuthContext.Provider value={{ user: { ...user, name: "U", email: "u@x" } } as never}>
      <MemoryRouter>{element}</MemoryRouter>
    </AuthContext.Provider>,
  );

const answer = (data: unknown) => {
  const sent: { url: string; method: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    sent.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : null });
    return Response.json(data);
  });
  return sent;
};

it("the inbox shows what is approved, and rejecting needs a reason", async () => {
  const sent = answer({ items: [task()] });
  show(<ApprovalsPage />);
  const card = within(await screen.findByRole("article"));
  await userEvent.click(card.getByRole("button", { name: "Show details" }));
  expect(card.getByText(/ISO 9001 expired/)).toBeTruthy();
  expect(card.getByText(/Only source/)).toBeTruthy();
  await userEvent.click(card.getByRole("button", { name: /^Reject/ }));
  const reject = card.getByRole("button", { name: "Reject" }) as HTMLButtonElement;
  expect(reject.disabled).toBe(true);
  await userEvent.type(card.getByLabelText("Reason for rejecting"), "No");
  await userEvent.click(reject);
  await waitFor(() =>
    expect(sent.find((call) => call.method === "POST")).toMatchObject({
      url: expect.stringMatching(/approvals\/5\/decision$/),
      body: { decision: "REJECTED", reason: "No" },
    }),
  );
});

it.each([
  ["the preparer", { id: 3, role: 1 as UserRole }, {}],
  ["a lower role", { id: 9, role: 3 as UserRole }, {}],
  ["someone other than the named person", { id: 2, role: 1 as UserRole }, { approverUserId: 8 }],
  ["anyone, once decided", { id: 2, role: 2 as UserRole }, { status: "APPROVED" as const }],
])("no approve button for %s", async (_name, user, patch) => {
  answer({ items: [task(patch)] });
  show(<ApprovalsPage />, user);
  await screen.findByRole("article");
  expect(screen.queryByRole("button", { name: /^Approve / })).toBeNull();
});

const view = (patch: Partial<SourcingView> = {}): SourcingView => ({
  eligibility: [
    {
      lineItemId: 1, supplierId: 7, result: "BLOCKED", score: 61.5,
      reasons: [{ code: "CERTIFICATE_EXPIRED", result: "BLOCKED", message: "ISO 9001 expired on 2020-01-01." }],
      components: { matchTier: 1, certificates: 0, region: null, responseRate: 0.5 },
    },
  ],
  exceptions: [],
  shortlist: { task: null, approved: true, canSubmit: false },
  escalations: [],
  enquiries: [],
  ...patch,
});

it("a blocked supplier shows its reason and score, and can only be used with an approved exception", async () => {
  expect(supplierCheckOf(view(), 1, 7).barred).toBe(true);
  expect(supplierCheckOf(view({ exceptions: [task()] }), 1, 7).barred).toBe(true);
  expect(supplierCheckOf(view({ exceptions: [task({ status: "APPROVED" })] }), 1, 7).barred).toBe(false);
  const ask = vi.fn(async () => true);
  show(
    <SupplierCheck supplierName="Acme" check={view().eligibility[0]!} editable busy={false} onRequestException={ask} onChanged={vi.fn()} />,
  );
  expect(screen.getByText("Blocked")).toBeTruthy();
  expect(screen.getByText(/ISO 9001 expired/)).toBeTruthy();
  expect(screen.getByText(/Score 62 of 100.*Region no data.*Past replies 50%/)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Request exception" }));
  await userEvent.type(screen.getByLabelText(/Why should Acme/), "Only source");
  await userEvent.click(screen.getByRole("button", { name: "Request exception" }));
  expect(ask).toHaveBeenCalledWith("Only source");
});

const enquiry = (patch: Partial<EnquiryState["current"]>, delivery: EnquiryState["delivery"] = null): EnquiryState => ({
  enquiryId: 4,
  current: {
    version: 2, status: "DRAFT", toEmail: "a@x", deadline: "2099-01-01T10:00:00Z", sentAt: null,
    terms: { deliveryTerms: "", paymentTerms: "", quoteValidityDays: null, notes: "" }, ...patch,
  },
  versionCount: 2,
  task: null,
  delivery,
});

it("enquiries can only be submitted with a deadline and sent when approved", () => {
  const steps = (row: EnquiryState, patch: Partial<SourcingView> = {}) => {
    const { unmount } = show(
      <EnquirySteps rfqId="1" sourcing={view({ enquiries: [row], ...patch })} unsaved={false} editing={null} onEdit={vi.fn()} onChanged={vi.fn()} />,
    );
    const enabled = (name: RegExp) => !(screen.getByRole("button", { name }) as HTMLButtonElement).disabled;
    const result = { submit: enabled(/^Submit/), send: enabled(/^Send/) };
    unmount();
    return result;
  };
  expect(steps(enquiry({ deadline: null }))).toEqual({ submit: false, send: false });
  expect(steps(enquiry({}))).toEqual({ submit: true, send: false });
  expect(steps(enquiry({ status: "PENDING_APPROVAL" }))).toEqual({ submit: false, send: false });
  expect(steps(enquiry({ status: "APPROVED" }))).toEqual({ submit: false, send: true });
  expect(steps(enquiry({ status: "APPROVED" }), { shortlist: { task: null, approved: false, canSubmit: true } })).toEqual({ submit: false, send: false });
});

it("an enquiry on its way shows its tries and cannot be edited", () => {
  show(
    <EnquiryStatusRow
      enquiry={enquiry({ status: "APPROVED" }, { status: "UNKNOWN", attempts: 1, maxAttempts: 4, nextAttemptAt: "2027-01-01T00:00:00Z", lastError: "socket hang up" })}
      onEditTerms={vi.fn()}
      onChanged={vi.fn()}
    />,
  );
  expect(screen.getByText("Version 2")).toBeTruthy();
  expect(screen.getByText("Checking whether it was sent")).toBeTruthy();
  expect(screen.getByText(/Try 1 of 4/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Edit deadline/ })).toBeNull();
});

it("an unplaced reply is linked to the enquiry the user chooses", async () => {
  const item: TriageItem = {
    id: 8, mailboxName: "Buyer", fromEmail: "s@x", subject: "Our offer", bodyText: "Hi", receivedAt: null,
    reason: "It does not say which enquiry it answers.",
    attachments: [{ id: 1, fileName: "bad.exe", version: 1, size: 2, saved: false, note: "Type not allowed." }],
    enquiries: [
      { enquiryId: 4, internalId: "RFQ-1", supplierName: "Acme", toEmail: "s@x", suggested: true },
      { enquiryId: 6, internalId: "RFQ-2", supplierName: "Acme", toEmail: "s@x", suggested: true },
    ],
  };
  const sent = answer({ items: [item] });
  show(<ReplyTriagePage />);
  expect(await screen.findByText(/Type not allowed/)).toBeTruthy();
  const link = screen.getByRole("button", { name: "Link" }) as HTMLButtonElement;
  // Two likely enquiries: the app does not pick one.
  expect(link.disabled).toBe(true);
  await userEvent.selectOptions(screen.getByLabelText("Enquiry it answers"), "6");
  await userEvent.click(link);
  await waitFor(() =>
    expect(sent.find((call) => call.method === "POST")).toMatchObject({
      url: expect.stringMatching(/triage\/8\/link$/),
      body: { enquiryId: 6 },
    }),
  );
});
