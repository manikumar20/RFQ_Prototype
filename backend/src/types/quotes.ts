export type QuoteLine = {
  lineItemId: number;
  /** Null: no price given. Never zero. */
  unitPrice: number | null;
  quantity: number | null;
  unit: string;
  leadTimeDays: number | null;
  deviation: string;
  /** Null: not checked yet. */
  compliant: boolean | null;
  sourceText: string;
};

export type QuoteTerms = {
  currency: string;
  validUntil: string | null;
  deliveryTerms: string;
  paymentTerms: string;
  freight: number | null;
  taxes: number | null;
  exclusions: string;
};

export type Quote = QuoteTerms & {
  id: number;
  rfqId: number;
  enquiryId: number;
  supplierId: number;
  supplierName: string;
  replyId: number | null;
  revision: number;
  status: "DRAFT" | "CONFIRMED";
  sourceName: string;
  confirmedBy: number | null;
  lines: QuoteLine[];
};

export type QuoteInput = QuoteTerms & { lines: Omit<QuoteLine, "sourceText">[] };

export type FxRate = {
  id: number;
  currency: string;
  /** One unit of the currency in the base currency. */
  rate: number;
  rateDate: string;
  source: string;
};

export type CompareInput = {
  criteriaVersion: number;
  baseCurrency: string;
  weights: { landedCost: number; leadTime: number };
  rates: FxRate[];
  lines: { id: number; item: string; description: string; quantity: string; unit: string }[];
  quotes: Quote[];
  /** Why a supplier may not get a line, by "line:supplier". */
  barred: Record<string, string>;
};

export type Offer = {
  quoteId: number;
  supplierId: number;
  supplierName: string;
  unitPrice: number | null;
  currency: string;
  goods: number | null;
  freight: number | null;
  taxes: number | null;
  /** In the base currency. */
  landedCost: number | null;
  leadTimeDays: number | null;
  compliant: boolean | null;
  deviation: string;
  /** Why it is not scored; empty when it is. */
  leftOut: string;
  notes: string[];
  score: number | null;
  components: { landedCost: number; leadTime: number } | null;
  rank: number | null;
};

export type Comparison = {
  baseCurrency: string;
  weights: CompareInput["weights"];
  lines: (CompareInput["lines"][number] & { offers: Offer[] })[];
  suppliers: { supplierId: number; supplierName: string; scoredLines: number; landedTotal: number }[];
};

export type Allocation = { lineItemId: number; supplierId: number; reason: string };
