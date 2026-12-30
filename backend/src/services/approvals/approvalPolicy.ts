import type { ApprovalPolicy } from "../../types/approvals.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";

export type PolicyFacts = {
  categories: string[];
  /** Null when no price is known yet. */
  value: { amount: number; currency: string } | null;
};

const norm = (value: string) => value.trim().toUpperCase();

const hasBand = (policy: ApprovalPolicy) =>
  policy.minValue !== null || policy.maxValue !== null;

const bandApplies = (policy: ApprovalPolicy, value: PolicyFacts["value"]) => {
  if (!hasBand(policy)) return true;
  // An amount in another currency, or no amount, cannot be placed in a band.
  if (!value || norm(value.currency) !== norm(policy.currency)) return false;
  return (
    (policy.minValue === null || value.amount >= policy.minValue) &&
    (policy.maxValue === null || value.amount < policy.maxValue)
  );
};

/** The closest rule wins: its category first, then a rule with a value band. */
const bestFor = (policies: ApprovalPolicy[], category: string, value: PolicyFacts["value"]) =>
  policies
    .filter(
      (policy) =>
        (!policy.category || norm(policy.category) === norm(category)) &&
        bandApplies(policy, value),
    )
    .sort(
      (a, b) =>
        Number(Boolean(b.category)) - Number(Boolean(a.category)) ||
        Number(hasBand(b)) - Number(hasBand(a)) ||
        (b.minValue ?? 0) - (a.minValue ?? 0) ||
        b.id - a.id,
    )[0];

/**
 * The rule that decides who approves. Work covering several categories needs
 * the highest authority any of them asks for. No rule means no approval.
 */
export const choosePolicy = (
  policies: ApprovalPolicy[],
  facts: PolicyFacts,
): ApprovalPolicy => {
  const categories = facts.categories.length ? facts.categories : [""];
  const chosen = categories.map((category) => {
    const policy = bestFor(policies, category, facts.value);
    if (policy) return policy;
    throw AppError(
      HTTP_STATUS.CONFLICT,
      `No approval rule covers this${category ? ` (${category})` : ""}. A Super Admin has to add one under Approvals.`,
      { code: "APPROVAL_RULE_MISSING" },
    );
  });
  const named = chosen.filter((policy) => policy.approverUserId !== null);
  if (new Set(named.map((policy) => policy.approverUserId)).size > 1) {
    throw AppError(
      HTTP_STATUS.CONFLICT,
      "The approval rules name different people for the categories in this request. A Super Admin has to change them.",
      { code: "APPROVAL_RULES_CONFLICT" },
    );
  }
  return (
    named[0] ??
    chosen.reduce((best, policy) =>
      (policy.approverRole ?? 0) < (best.approverRole ?? 0) ? policy : best,
    )
  );
};
