/**
 * Business rules that people may want to change. Every value marked
 * PLACEHOLDER is an assumption until the business confirms it. Who approves
 * what is not here: it is in the approval_policies table (Approvals > Rules).
 */

/** PLACEHOLDER. Certificates a supplier must hold; "*" means every category. */
export const MANDATORY_CERTIFICATES: { type: string; categories: "*" | string[] }[] = [
  { type: "ISO 9001", categories: "*" },
];

/** PLACEHOLDER. A certificate ending within this many days needs a look. */
export const CERTIFICATE_WARNING_DAYS = 30;

/** PLACEHOLDER. Shares of the supplier score; parts without data are left out. */
export const SUPPLIER_SCORE_WEIGHTS = {
  matchTier: 40,
  certificates: 25,
  region: 15,
  responseRate: 20,
} as const;

/** PLACEHOLDER. How strong each way of finding a supplier is, 0 to 1. */
export const MATCH_TIER_SCORES = {
  PRODUCT: 1,
  LAST_TIME: 0.9,
  PARENT_OEM: 0.8,
  MANUFACTURER: 0.7,
  PART: 0.6,
  CATEGORY: 0.4,
  DESCRIPTION: 0.3,
} as const;

/** PLACEHOLDER. Days an approver has before a request counts as overdue. */
export const APPROVAL_DUE_DAYS = 2;

/** PLACEHOLDER. Time zone used when a quote deadline is written in an email. */
export const ENQUIRY_TIME_ZONE = "Asia/Dubai";

export const OUTBOX = {
  /** Tries before an email is left for a person to retry. */
  MAX_ATTEMPTS: 4,
  /** Wait after the 1st, 2nd, 3rd... try. Also gives Sent Items time to update. */
  RETRY_DELAYS_MS: [60_000, 5 * 60_000, 15 * 60_000],
  /** A try running longer than this was cut off, so its result is unknown. */
  STUCK_AFTER_MS: 5 * 60_000,
  POLL_MS: 15_000,
} as const;

/** PLACEHOLDER. Currency all quotes are compared in. */
export const BASE_CURRENCY = "AED";

/** Raise it whenever the weights or the landed-cost rule change. */
export const EVALUATION_CRITERIA_VERSION = 1;

/**
 * PLACEHOLDER. Shares of the bid score. The cheapest and the fastest offer on
 * a line get full marks; the others get a proportional part.
 */
export const BID_SCORE_WEIGHTS = { landedCost: 70, leadTime: 30 } as const;

/**
 * PLACEHOLDER. Landed cost = unit price x quantity + freight + duties and
 * taxes. Freight and taxes are given per quote, so they are split over its
 * priced lines by value. See services/quotes/comparison.ts.
 */

/** Units that can be converted into each other, in terms of the same measure. */
export const UNIT_FACTORS: Record<string, { measure: string; factor: number }> = {
  G: { measure: "mass", factor: 0.001 },
  KG: { measure: "mass", factor: 1 },
  LB: { measure: "mass", factor: 0.45359237 },
  T: { measure: "mass", factor: 1000 },
  MM: { measure: "length", factor: 0.001 },
  CM: { measure: "length", factor: 0.01 },
  FT: { measure: "length", factor: 0.3048 },
  M: { measure: "length", factor: 1 },
};
