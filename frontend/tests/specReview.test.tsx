import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { SpecReviewTab } from "@/components/rfq/SpecReviewTab";
import { canVerifyTogether, parseFieldValue } from "@/lib/fieldValue";
import type { SpecReview, SpecReviewField } from "@/types/evidence";

const field = (patch: Partial<SpecReviewField>): SpecReviewField => ({
  key: "quantity",
  label: "Quantity",
  dataType: "NUMBER",
  required: true,
  value: "4",
  status: "UNVERIFIED",
  clarification: null,
  exception: null,
  evidence: {
    origin: "AI",
    extractedValue: "4",
    documentId: 9,
    documentName: "rfq.pdf",
    documentVersion: 1,
    page: 3,
    location: "",
    span: "10 Ball valve 4 PCS",
    sourceCheck: "FOUND",
    confidence: 0.95,
    verifiedByName: "",
    correctedByName: "",
  },
  ...patch,
});

const review = (fields: SpecReviewField[], patch: Partial<SpecReview> = {}): SpecReview => ({
  editable: true,
  readyForSourcing: false,
  header: [],
  lines: [
    { lineItemId: 1, customerItemNumber: "10", description: "Ball valve", problems: [], fields },
  ],
  ...patch,
});

/** Answers every request with `data`; returns what was sent. */
const answer = (data: SpecReview) => {
  const sent: { url: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
    return Response.json(data);
  });
  return sent;
};

const show = (props: Partial<Parameters<typeof SpecReviewTab>[0]> = {}) => {
  const onValueChanged = vi.fn();
  render(
    <SpecReviewTab rfqId="5" extracting={false} unsavedChanges={false} onValueChanged={onValueChanged} {...props} />,
  );
  return onValueChanged;
};

const rowOf = async (label: string) =>
  (await screen.findByText(label)).closest("tr") as HTMLTableRowElement;

it("shows the value with its document, page, text and confidence", async () => {
  answer(review([field({})]));
  show();
  const row = within(await rowOf("Quantity"));
  expect(row.getByText("4")).toBeTruthy();
  expect(row.getByRole("button", { name: "rfq.pdf, page 3" })).toBeTruthy();
  expect(row.getByText(/10 Ball valve 4 PCS/)).toBeTruthy();
  expect(row.getByText(/Confidence 95%/)).toBeTruthy();
  expect(row.getByText("Unverified")).toBeTruthy();
  expect(screen.getByText(/1 mandatory field has to be verified/)).toBeTruthy();
});

it("shows a missing mandatory value as not found, without a verify button", async () => {
  answer(
    review([
      field({
        value: null,
        evidence: null,
        clarification: { note: "Quantity is mandatory and was not found.", createdByName: "" },
      }),
    ]),
  );
  show();
  const row = within(await rowOf("Quantity"));
  expect(row.getByText("Not found")).toBeTruthy();
  expect(row.getByText(/was not found\./)).toBeTruthy();
  expect(row.queryByRole("button", { name: "Verify Quantity" })).toBeNull();
});

it("verifies the value the user saw", async () => {
  const sent = answer(review([field({})]));
  show();
  await userEvent.click(await screen.findByRole("button", { name: "Verify Quantity" }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toEqual({
    url: expect.stringMatching(/\/api\/rfqs\/5\/spec-review\/verify$/),
    body: { fields: [{ lineItemId: 1, key: "quantity", value: "4" }] },
  });
});

it("sends a correction and tells the page to reload", async () => {
  const sent = answer(review([field({})]));
  const onValueChanged = show();
  await userEvent.click(await screen.findByRole("button", { name: "Correct Quantity" }));
  const input = screen.getByLabelText("New value for Quantity");
  await userEvent.clear(input);
  await userEvent.type(input, "6");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(onValueChanged).toHaveBeenCalled());
  expect(sent[1]?.body).toEqual({ lineItemId: 1, key: "quantity", value: "6" });
});

it("is read-only after sourcing has started and while other tabs have unsaved edits", async () => {
  answer(review([field({})], { editable: false }));
  show();
  await rowOf("Quantity");
  expect(screen.queryByRole("button", { name: "Verify Quantity" })).toBeNull();
  answer(review([field({ label: "Unit" })]));
  show({ unsavedChanges: true });
  expect(await screen.findByText(/Save or undo your changes/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Verify Unit" })).toBeNull();
});

it("bulk verify leaves out values that need a closer look", () => {
  const evidence = field({}).evidence!;
  expect(canVerifyTogether(field({}))).toBe(true);
  expect(canVerifyTogether(field({ value: null }))).toBe(false);
  expect(canVerifyTogether(field({ evidence: null }))).toBe(false);
  expect(canVerifyTogether(field({ evidence: { ...evidence, sourceCheck: "NOT_FOUND" } }))).toBe(false);
  expect(canVerifyTogether(field({ evidence: { ...evidence, sourceCheck: "UNCHECKED" } }))).toBe(false);
});

it("turns typed text back into lists and pairs", () => {
  expect(parseFieldValue("MANUFACTURER_LIST", "Cameron | T31\nVelan")).toEqual([
    { name: "Cameron", partNumber: "T31" },
    { name: "Velan", partNumber: "" },
  ]);
  expect(parseFieldValue("LIST", "a\n\n b ")).toEqual(["a", "b"]);
  expect(parseFieldValue("KEY_VALUE", "Size | 2 in")).toEqual([{ name: "Size", value: "2 in" }]);
  expect(parseFieldValue("NUMBER", " 4 ")).toBe("4");
});
