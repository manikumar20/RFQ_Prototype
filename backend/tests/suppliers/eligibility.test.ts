import { describe, expect, it } from "vitest";
import type { SupplierFacts } from "../../src/db/rfq/eligibilityDb.js";
import { checkSupplier } from "../../src/services/suppliers/eligibility.js";

const RULES = { mandatoryCertificates: [{ type: "ISO 9001", categories: "*" as const }], warningDays: 30 };
const supplier = (patch: Partial<SupplierFacts> = {}): SupplierFacts => ({
  id: 1, name: "S", isActive: true, approvalStatus: "APPROVED", country: "", region: "",
  certificates: [{ type: "ISO 9001", expiryDate: "2028-01-01" }],
  restrictions: [], enquiriesSent: 0, enquiriesAnswered: 0, ...patch,
});
const check = (
  patch: Partial<SupplierFacts> = {},
  line: { lineCategories?: string[]; deliveryPlace?: string } = {},
  rules: Parameters<typeof checkSupplier>[1] = RULES,
) => {
  const outcome = checkSupplier(
    { supplier: supplier(patch), matchMethod: "PRODUCT", lineCategories: ["VALVE"], deliveryPlace: "Doha, Qatar", today: "2027-01-10", ...line },
    rules,
  );
  return { ...outcome, codes: outcome.reasons.map((reason) => reason.code) };
};

describe("supplier eligibility", () => {
  it.each([
    ["everything in order", {}, "ELIGIBLE", "ALL_CHECKS_PASSED"],
    ["blocked in the master", { approvalStatus: "BLOCKED" }, "BLOCKED", "SUPPLIER_BLOCKED"],
    ["inactive", { isActive: false }, "BLOCKED", "SUPPLIER_INACTIVE"],
    ["provisional", { approvalStatus: "PROVISIONAL" }, "REVIEW", "SUPPLIER_PROVISIONAL"],
    ["certificate expired yesterday", { certificates: [{ type: "ISO 9001", expiryDate: "2027-01-09" }] }, "BLOCKED", "CERTIFICATE_EXPIRED"],
    ["certificate valid through today", { certificates: [{ type: "ISO 9001", expiryDate: "2027-01-10" }] }, "REVIEW", "CERTIFICATE_EXPIRING"],
    ["certificate ending in 30 days", { certificates: [{ type: "ISO 9001", expiryDate: "2027-02-09" }] }, "REVIEW", "CERTIFICATE_EXPIRING"],
    ["certificate ending in 31 days", { certificates: [{ type: "ISO 9001", expiryDate: "2027-02-10" }] }, "ELIGIBLE", "ALL_CHECKS_PASSED"],
    ["no certificate on file", { certificates: [] }, "REVIEW", "CERTIFICATE_MISSING"],
    ["expiry not known", { certificates: [{ type: "ISO 9001", expiryDate: null }] }, "REVIEW", "CERTIFICATE_EXPIRY_UNKNOWN"],
    ["type written another way", { certificates: [{ type: "iso-9001:2015", expiryDate: "2028-01-01" }] }, "ELIGIBLE", "ALL_CHECKS_PASSED"],
    ["restricted category", { restrictions: [{ type: "CATEGORY", value: "valve", reason: "" }] }, "BLOCKED", "CATEGORY_RESTRICTED"],
    ["another category", { restrictions: [{ type: "CATEGORY", value: "CABLE", reason: "" }] }, "ELIGIBLE", "ALL_CHECKS_PASSED"],
    ["restricted region", { restrictions: [{ type: "REGION", value: "Qatar", reason: "" }] }, "BLOCKED", "REGION_RESTRICTED"],
    ["region that cannot be told", { restrictions: [{ type: "REGION", value: "UAE", reason: "" }] }, "REVIEW", "REGION_UNKNOWN"],
  ] as [string, Partial<SupplierFacts>, string, string][])("%s", (_name, patch, result, code) => {
    const outcome = check(patch);
    expect(outcome.result).toBe(result);
    expect(outcome.codes).toContain(code);
    expect(outcome.reasons.every((reason) => reason.message)).toBe(true);
  });

  it("a renewed certificate makes an expired copy irrelevant", () => {
    expect(
      check({ certificates: [
        { type: "ISO 9001", expiryDate: "2020-01-01" },
        { type: "ISO 9001", expiryDate: "2029-01-01" },
      ] }).result,
    ).toBe("ELIGIBLE");
  });

  it("missing line or delivery data gives REVIEW, not a guess", () => {
    const category = { restrictions: [{ type: "CATEGORY" as const, value: "VALVE", reason: "" }] };
    expect(check(category, { lineCategories: [] })).toMatchObject({ result: "REVIEW", codes: ["CATEGORY_UNKNOWN"] });
    const rules = { mandatoryCertificates: [{ type: "API 6D", categories: ["VALVE"] }], warningDays: 30 };
    expect(check({}, { lineCategories: [] }, rules).codes).toEqual(["CERTIFICATE_NEED_UNKNOWN"]);
    expect(check({}, { lineCategories: ["CABLE"] }, rules).result).toBe("ELIGIBLE");
  });

  it("the worst reason decides and comes first", () => {
    const outcome = check({ approvalStatus: "PROVISIONAL", certificates: [{ type: "ISO 9001", expiryDate: "2020-01-01" }] });
    expect(outcome.result).toBe("BLOCKED");
    expect(outcome.codes[0]).toBe("CERTIFICATE_EXPIRED");
  });

  it("scores by hand-worked example and leaves unknown parts out", () => {
    // tier 1 × 40 + certificates 1 × 25 + region 1 × 15 + 3 of 4 replies × 20 = 95 of 100
    expect(check({ country: "Qatar", enquiriesSent: 4, enquiriesAnswered: 3 })).toMatchObject({
      score: 95,
      components: { matchTier: 1, certificates: 1, region: 1, responseRate: 0.75 },
    });
    // No history and no home region: only tier and certificates count, 0 of 25 and 40 of 40.
    expect(check({ certificates: [] })).toMatchObject({
      score: 61.54,
      components: { matchTier: 1, certificates: 0, region: null, responseRate: null },
    });
  });
});
