import { expect, it } from "vitest";
import { compareQuotes, convertPrice, parseAmount } from "../../src/services/quotes/comparison.js";
import type { CompareInput, Quote, QuoteLine } from "../../src/types/quotes.js";

const line = (lineItemId: number, unitPrice: number | null, more: Partial<QuoteLine> = {}): QuoteLine => ({
  lineItemId, unitPrice, quantity: null, unit: "PCS", leadTimeDays: 20, deviation: "", compliant: true, sourceText: "", ...more,
});
const quote = (supplierId: number, lines: QuoteLine[], more: Partial<Quote> = {}): Quote => ({
  id: supplierId, rfqId: 1, enquiryId: supplierId, supplierId, supplierName: `S${supplierId}`, replyId: null, revision: 1,
  status: "CONFIRMED", sourceName: "", confirmedBy: 1, currency: "AED", validUntil: null, deliveryTerms: "", paymentTerms: "",
  freight: 0, taxes: 0, exclusions: "", lines, ...more,
});
const input = (quotes: Quote[], more: Partial<CompareInput> = {}): CompareInput => ({
  criteriaVersion: 1, baseCurrency: "AED", weights: { landedCost: 70, leadTime: 30 },
  rates: [{ id: 1, currency: "USD", rate: 3.5, rateDate: "2026-01-01", source: "test" }],
  lines: [
    { id: 1, item: "10", description: "A", quantity: "4", unit: "PCS" },
    { id: 2, item: "20", description: "B", quantity: "1", unit: "PCS" },
  ],
  quotes, barred: {}, ...more,
});
const offer = (result: ReturnType<typeof compareQuotes>, supplierId: number, index = 0) =>
  result.lines[index]!.offers.find((row) => row.supplierId === supplierId)!;

it("works out landed cost and score as by hand", () => {
  // S1: 4 x 100 + 1 x 100 = 500 USD. Line 1 is 80% of it, so 40 of 50 freight and 8 of 10 taxes:
  // 448 USD x 3.5 = 1568 AED. S2: 4 x 500 = 2000 AED.
  const result = compareQuotes(
    input([
      quote(1, [line(1, 100, { leadTimeDays: 40 }), line(2, 100)], { currency: "USD", freight: 50, taxes: 10 }),
      quote(2, [line(1, 500, { leadTimeDays: 20 })]),
    ]),
  );
  expect(offer(result, 1)).toMatchObject({ goods: 1400, freight: 140, taxes: 28, landedCost: 1568, score: 85, rank: 1 });
  // 70 x 1568 / 2000 = 54.88, plus the full 30.
  expect(offer(result, 2)).toMatchObject({ landedCost: 2000, score: 84.88, rank: 2 });
  expect(offer(result, 2).components).toEqual({ landedCost: 54.88, leadTime: 30 });
});

it("gives the same answer every time", () => {
  const same = input([quote(1, [line(1, 9.99)]), quote(2, [line(1, 9.99)])]);
  expect(compareQuotes(same)).toEqual(compareQuotes(structuredClone(same)));
  expect(offer(compareQuotes(same), 1).rank).toBe(1);
});

it.each([
  ["Price missing.", [line(1, null)], {}, {}],
  ["No exchange rate for JPY.", [line(1, 5)], { currency: "JPY" }, {}],
  ["Currency missing.", [line(1, 5)], { currency: "" }, {}],
  ["Units differ: PCS asked, KG quoted.", [line(1, 5, { unit: "KG" })], {}, {}],
  ["Compliance not checked.", [line(1, 5, { compliant: null })], {}, {}],
  ["Does not meet the specification.", [line(1, 0.01, { compliant: false, leadTimeDays: 1 })], {}, {}],
  ["Supplier blocked.", [line(1, 5)], {}, { barred: { "1:1": "Supplier blocked." } }],
] as [string, QuoteLine[], Partial<Quote>, Partial<CompareInput>][])(
  "leaves an offer out: %s",
  (reason, lines, more, inputMore) => {
    const result = compareQuotes(input([quote(1, lines, more), quote(2, [line(1, 100)])], inputMore));
    expect(offer(result, 1)).toMatchObject({ leftOut: reason, score: null, rank: null });
    // The one left out does not set the benchmark either.
    expect(offer(result, 2)).toMatchObject({ score: 100, rank: 1 });
  },
);

it("a missing price is null, never zero", () => {
  expect(offer(compareQuotes(input([quote(1, [line(1, null)])])), 1)).toMatchObject({ unitPrice: null, landedCost: null });
});

it("says when freight, taxes or lead time were not given", () => {
  const result = compareQuotes(input([quote(1, [line(1, 5, { leadTimeDays: null })], { freight: null, taxes: null })]));
  expect(offer(result, 1)).toMatchObject({ freight: null, taxes: null, score: 70 });
  expect(offer(result, 1).notes).toHaveLength(3);
});

it("converts prices between units of the same kind", () => {
  expect(convertPrice(10, "each", "PCS")).toBe(10);
  expect(convertPrice(2, "kg", "ton")).toBe(2000);
  expect(convertPrice(3, "KG", "M")).toBeNull();
});

it.each([
  ["1,234.50", 1234.5], ["1.234,50", 1234.5], ["1,234", 1234], ["12,5", 12.5], ["USD 99.00", 99],
  ["", null], ["on request", null], ["-5", null],
])("reads the amount %s", (printed, value) => expect(parseAmount(printed)).toBe(value));
