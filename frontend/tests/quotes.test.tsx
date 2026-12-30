import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { BidComparison } from "@/components/rfq/BidComparison";
import { QuoteForm } from "@/components/rfq/QuoteForm";
import { closesIn } from "@/constants/rfq";
import type { Comparison, Offer, Quote } from "@/types/quotes";

const offer = (supplierId: number, supplierName: string, more: Partial<Offer> = {}): Offer => ({
  supplierId, supplierName, unitPrice: 100, currency: "AED", goods: 400, freight: 0, taxes: 0, landedCost: 400,
  leadTimeDays: 20, compliant: true, deviation: "", leftOut: "", notes: [], score: 100,
  components: { landedCost: 70, leadTime: 30 }, rank: 1, ...more,
});
const comparison: Comparison = {
  baseCurrency: "AED",
  weights: { landedCost: 70, leadTime: 30 },
  lines: [
    {
      id: 1, item: "10", description: "Valve", quantity: "4", unit: "PCS",
      offers: [
        offer(1, "Best Co"),
        offer(2, "Second Co", { score: 80, rank: 2, landedCost: 500 }),
        offer(3, "Open Co", { unitPrice: null, landedCost: null, leftOut: "Price missing.", score: null, components: null, rank: null }),
      ],
    },
  ],
  suppliers: [],
};

it("needs a reason when the best score is not chosen, and never offers an unscored bid", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<BidComparison rfqId="1" comparison={comparison} locked={false} busy={false} onSubmit={onSubmit} />);
  expect(screen.getByText("Missing")).toBeTruthy();
  expect(screen.getAllByRole("radio")).toHaveLength(2);

  const submit = screen.getByRole("button", { name: "Submit award for approval" });
  await user.click(screen.getByRole("radio", { name: "Award line 10 to Second Co" }));
  expect((submit as HTMLButtonElement).disabled).toBe(true);
  await user.type(screen.getByRole("textbox", { name: "Reason for line 10" }), "Local stock");
  await user.click(submit);
  expect(onSubmit).toHaveBeenCalledWith([{ lineItemId: 1, supplierId: 2, reason: "Local stock" }]);
});

it("keeps an empty price empty and refuses text", async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn();
  const quote: Quote = {
    id: 1, supplierId: 1, supplierName: "Best Co", revision: 1, revisions: 1, status: "DRAFT", sourceName: "q.xlsx",
    currency: "AED", validUntil: null, deliveryTerms: "", paymentTerms: "", freight: null, taxes: null, exclusions: "",
    lines: [{ lineItemId: 1, unitPrice: null, quantity: null, unit: "PCS", leadTimeDays: null, deviation: "", compliant: null, sourceText: "" }],
  };
  render(<QuoteForm quote={quote} lines={comparison.lines} locked={false} busy={false} onConfirm={onConfirm} />);
  const price = screen.getByRole("textbox", { name: "Unit price, line 1" });
  await user.type(price, "abc");
  await user.click(screen.getByRole("button", { name: "Confirm quote" }));
  expect(screen.getByRole("alert").textContent).toContain("not a valid number");
  await user.clear(price);
  await user.click(screen.getByRole("button", { name: "Confirm quote" }));
  expect(onConfirm.mock.calls[0]![0]).toMatchObject({ freight: null, lines: [{ unitPrice: null, compliant: null }] });
});

it("counts down to the closing date", () => {
  vi.useFakeTimers({ now: new Date(2026, 4, 10, 15) });
  expect([closesIn("2026-05-13"), closesIn("2026-05-10"), closesIn("2026-05-09"), closesIn(null)]).toEqual([
    "In 3 days", "Today", "1 day overdue", "—",
  ]);
  vi.useRealTimers();
});
