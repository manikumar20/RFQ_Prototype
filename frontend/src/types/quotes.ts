import type { ApprovalTask } from "@/types/approvals";
import type { RfqStatus } from "@/constants/rfq";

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

export type Quote = {
  id: number;
  supplierId: number;
  supplierName: string;
  revision: number;
  revisions: number;
  status: "DRAFT" | "CONFIRMED";
  sourceName: string;
  currency: string;
  validUntil: string | null;
  deliveryTerms: string;
  paymentTerms: string;
  freight: number | null;
  taxes: number | null;
  exclusions: string;
  lines: QuoteLine[];
};

export type Offer = {
  supplierId: number;
  supplierName: string;
  unitPrice: number | null;
  currency: string;
  goods: number | null;
  freight: number | null;
  taxes: number | null;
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

type AskedLine = { id: number; item: string; description: string; quantity: string; unit: string };

export type Comparison = {
  baseCurrency: string;
  weights: { landedCost: number; leadTime: number };
  lines: (AskedLine & { offers: Offer[] })[];
  suppliers: { supplierId: number; supplierName: string; scoredLines: number; landedTotal: number }[];
};

export type FxRate = { id: number; currency: string; rate: number; rateDate: string; source: string };

export type QuotesView = {
  baseCurrency: string;
  rates: FxRate[];
  lines: AskedLine[];
  quotes: Quote[];
  waiting: { enquiryId: number; supplierName: string }[];
  comparison: Comparison | null;
  award: ApprovalTask | null;
};

export type Allocation = { lineItemId: number; supplierId: number; reason: string };

export type AwardPayload = {
  baseCurrency: string;
  total: number;
  rates: Omit<FxRate, "id">[];
  allocations: {
    lineItemId: number;
    item: string;
    description: string;
    quantity: string;
    unit: string;
    supplierId: number;
    supplierName: string;
    unitPrice: number;
    currency: string;
    landedCost: number;
    leadTimeDays: number | null;
    score: number;
    best: { supplierName: string; landedCost: number; score: number } | null;
    reason: string;
    exceptionTaskId: number | null;
  }[];
  notAwarded: { item: string; description: string }[];
};

export type Dashboard = {
  stages: { status: RfqStatus; count: number }[];
  cases: {
    id: number;
    internalId: string;
    customer: string;
    status: RfqStatus;
    closingDate: string | null;
    buyer: string;
    overdue: boolean;
  }[];
  cycle: { days: number | null; count: number };
  responses: { sent: number; answered: number };
  buyers: { name: string; count: number }[];
  costs: { id: number; internalId: string; calls: number; costUsd: number | null }[];
};
