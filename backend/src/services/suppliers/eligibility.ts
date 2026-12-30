import {
  CERTIFICATE_WARNING_DAYS,
  MANDATORY_CERTIFICATES,
  MATCH_TIER_SCORES,
  SUPPLIER_SCORE_WEIGHTS,
} from "../../config/businessRules.js";
import type { SupplierFacts } from "../../db/rfq/eligibilityDb.js";
import type { SupplierMatchMethod } from "../../types/rfq.js";
import {
  ELIGIBILITY,
  type EligibilityReason,
  type EligibilityResult,
  type ScoreComponents,
} from "../../types/sourcing.js";

/**
 * Decides, with no AI, whether a supplier may be used for a line. Anything the
 * data cannot answer is REVIEW, never ELIGIBLE and never BLOCKED.
 */

export type EligibilityInput = {
  supplier: SupplierFacts;
  matchMethod: SupplierMatchMethod;
  /** Categories of the line's product; empty when not known. */
  lineCategories: string[];
  /** Delivery location and address of the RFQ. */
  deliveryPlace: string;
  /** YYYY-MM-DD */
  today: string;
};

export type EligibilityRules = {
  mandatoryCertificates: { type: string; categories: "*" | string[] }[];
  warningDays: number;
};

const RULES: EligibilityRules = {
  mandatoryCertificates: MANDATORY_CERTIFICATES,
  warningDays: CERTIFICATE_WARNING_DAYS,
};

const norm = (value: string) => value.trim().toUpperCase().replace(/\s+/g, " ");
/** "ISO-9001:2015" and "ISO 9001" are the same certificate type. */
const certificateKey = (value: string) =>
  norm(value).replace(/:\s*(19|20)\d{2}$/, "").replace(/[^A-Z0-9]/g, "");

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** True when the place names the region as whole words. */
const mentions = (place: string, region: string) =>
  Boolean(norm(region)) &&
  new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(norm(region))}($|[^\\p{L}\\p{N}])`, "u").test(norm(place));

const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const SEVERITY: Record<EligibilityResult, number> = { ELIGIBLE: 0, REVIEW: 1, BLOCKED: 2 };

const checkCertificates = (input: EligibilityInput, rules: EligibilityRules) => {
  const reasons: EligibilityReason[] = [];
  const categories = input.lineCategories.map(norm);
  const warnUntil = addDays(input.today, rules.warningDays);
  let needed = 0;
  let valid = 0;
  for (const rule of rules.mandatoryCertificates) {
    const forCategories = rule.categories;
    if (forCategories !== "*") {
      if (!categories.length) {
        reasons.push({
          code: "CERTIFICATE_NEED_UNKNOWN",
          result: ELIGIBILITY.REVIEW,
          message: `The line has no category, so it is not known whether ${rule.type} is needed.`,
        });
        continue;
      }
      if (!forCategories.some((category) => categories.includes(norm(category)))) continue;
    }
    needed += 1;
    const held = input.supplier.certificates.filter(
      (row) => certificateKey(row.type) === certificateKey(rule.type),
    );
    const dated = held.flatMap((row) => (row.expiryDate ? [row.expiryDate] : [])).sort();
    const latest = dated.at(-1);
    // The one that lasts longest counts; an older expired copy does not matter.
    if (latest && latest >= input.today) {
      valid += 1;
      if (latest <= warnUntil) {
        reasons.push({
          code: "CERTIFICATE_EXPIRING",
          result: ELIGIBILITY.REVIEW,
          message: `${rule.type} expires on ${latest}.`,
        });
      }
    } else if (held.length > dated.length) {
      reasons.push({
        code: "CERTIFICATE_EXPIRY_UNKNOWN",
        result: ELIGIBILITY.REVIEW,
        message: `The expiry date of ${rule.type} is not known.`,
      });
    } else if (latest) {
      reasons.push({
        code: "CERTIFICATE_EXPIRED",
        result: ELIGIBILITY.BLOCKED,
        message: `${rule.type} expired on ${latest}.`,
      });
    } else {
      reasons.push({
        code: "CERTIFICATE_MISSING",
        result: ELIGIBILITY.REVIEW,
        message: `No ${rule.type} certificate is on file.`,
      });
    }
  }
  return { reasons, share: needed ? valid / needed : null };
};

const checkRestrictions = (input: EligibilityInput): EligibilityReason[] =>
  input.supplier.restrictions.flatMap((restriction): EligibilityReason[] => {
    const why = restriction.reason ? ` (${restriction.reason})` : "";
    if (restriction.type === "CATEGORY") {
      if (!input.lineCategories.length) {
        return [{
          code: "CATEGORY_UNKNOWN",
          result: ELIGIBILITY.REVIEW,
          message: `The supplier cannot supply ${restriction.value}, and this line has no category to compare.`,
        }];
      }
      return input.lineCategories.map(norm).includes(norm(restriction.value))
        ? [{
            code: "CATEGORY_RESTRICTED",
            result: ELIGIBILITY.BLOCKED,
            message: `The supplier cannot supply ${restriction.value}${why}.`,
          }]
        : [];
    }
    if (mentions(input.deliveryPlace, restriction.value)) {
      return [{
        code: "REGION_RESTRICTED",
        result: ELIGIBILITY.BLOCKED,
        message: `The supplier cannot deliver to ${restriction.value}${why}.`,
      }];
    }
    // "Ruwais" does not say it is in the UAE, so a person has to look.
    return [{
      code: "REGION_UNKNOWN",
      result: ELIGIBILITY.REVIEW,
      message: input.deliveryPlace.trim()
        ? `The supplier cannot deliver to ${restriction.value}. Check that the delivery place is outside it.`
        : `The supplier cannot deliver to ${restriction.value}, and the RFQ has no delivery place.`,
    }];
  });

const scoreOf = (components: ScoreComponents): number | null => {
  const known = Object.entries(SUPPLIER_SCORE_WEIGHTS).flatMap(([key, weight]) => {
    const value = components[key as keyof ScoreComponents];
    return value === null ? [] : [{ value, weight }];
  });
  const total = known.reduce((sum, row) => sum + row.weight, 0);
  if (!total) return null;
  const score = known.reduce((sum, row) => sum + row.value * row.weight, 0) / total;
  return Math.round(score * 10_000) / 100;
};

export const checkSupplier = (input: EligibilityInput, rules: EligibilityRules = RULES) => {
  const { supplier } = input;
  const reasons: EligibilityReason[] = [];
  if (!supplier.isActive) {
    reasons.push({
      code: "SUPPLIER_INACTIVE",
      result: ELIGIBILITY.BLOCKED,
      message: "The supplier is inactive.",
    });
  }
  if (supplier.approvalStatus === "BLOCKED") {
    reasons.push({
      code: "SUPPLIER_BLOCKED",
      result: ELIGIBILITY.BLOCKED,
      message: "The supplier is blocked in the supplier master.",
    });
  } else if (supplier.approvalStatus === "PROVISIONAL") {
    reasons.push({
      code: "SUPPLIER_PROVISIONAL",
      result: ELIGIBILITY.REVIEW,
      message: "The supplier is only provisionally approved.",
    });
  }
  const certificates = checkCertificates(input, rules);
  reasons.push(...certificates.reasons, ...checkRestrictions(input));
  reasons.sort((a, b) => SEVERITY[b.result] - SEVERITY[a.result]);

  const home = [supplier.country, supplier.region].filter((value) => value.trim());
  const components: ScoreComponents = {
    // A supplier added by hand has no match to judge.
    matchTier:
      (MATCH_TIER_SCORES as Partial<Record<SupplierMatchMethod, number>>)[input.matchMethod] ?? null,
    certificates: certificates.share,
    region:
      home.length && input.deliveryPlace.trim()
        ? home.some((region) => mentions(input.deliveryPlace, region)) ? 1 : 0
        : null,
    responseRate: supplier.enquiriesSent
      ? supplier.enquiriesAnswered / supplier.enquiriesSent
      : null,
  };
  return {
    result: reasons[0]?.result ?? ELIGIBILITY.ELIGIBLE,
    reasons: reasons.length
      ? reasons
      : [{
          code: "ALL_CHECKS_PASSED",
          result: ELIGIBILITY.ELIGIBLE,
          message: "Approved, certificates valid and no restriction applies.",
        }],
    score: scoreOf(components),
    components,
  };
};
