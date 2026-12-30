import { expect, it } from "vitest";
import { choosePolicy } from "../../src/services/approvals/approvalPolicy.js";
import type { ApprovalPolicy } from "../../src/types/approvals.js";

let id = 0;
const rule = (patch: Partial<ApprovalPolicy>): ApprovalPolicy => ({
  id: (id += 1), policyKey: `r${id}`, version: 1, scope: "AWARD", category: "", minValue: null, maxValue: null,
  currency: "", approverRole: 2, approverUserId: null, approverUserName: "", isPlaceholder: false, ...patch,
});
const usd = (amount: number) => ({ amount, currency: "USD" });

it("denies when no rule covers the case", () => {
  expect(() => choosePolicy([], { categories: [], value: null })).toThrow(/No approval rule/);
  const banded = rule({ minValue: 0, maxValue: 100, currency: "USD" });
  // No price yet, too high, exactly at the upper limit, or another currency.
  for (const value of [null, usd(500), usd(100), { amount: 50, currency: "AED" }]) {
    expect(() => choosePolicy([banded], { categories: [], value })).toThrow(/No approval rule/);
  }
  expect(choosePolicy([banded], { categories: [], value: usd(0) })).toBe(banded);
});

it("prefers the category's rule, then the value band", () => {
  const any = rule({});
  const low = rule({ minValue: 0, maxValue: 1000, currency: "USD" });
  const high = rule({ minValue: 1000, currency: "USD", approverRole: 1 });
  const valves = rule({ category: "Valve", approverRole: 1 });
  const rules = [any, low, high, valves];
  expect(choosePolicy(rules, { categories: [], value: usd(999.99) })).toBe(low);
  expect(choosePolicy(rules, { categories: [], value: usd(1000) })).toBe(high);
  expect(choosePolicy(rules, { categories: ["VALVE"], value: usd(5) })).toBe(valves);
  expect(choosePolicy(rules, { categories: ["CABLE"], value: null })).toBe(any);
});

it("several categories need the highest authority, or the one named person", () => {
  const any = rule({});
  const valves = rule({ category: "VALVE", approverRole: 1 });
  const cable = rule({ category: "CABLE", approverRole: null, approverUserId: 7 });
  const pump = rule({ category: "PUMP", approverRole: null, approverUserId: 8 });
  expect(choosePolicy([any, valves], { categories: ["SEAL", "VALVE"], value: null })).toBe(valves);
  expect(choosePolicy([any, valves, cable], { categories: ["VALVE", "CABLE"], value: null })).toBe(cable);
  expect(() => choosePolicy([any, cable, pump], { categories: ["CABLE", "PUMP"], value: null })).toThrow(/different people/);
});
