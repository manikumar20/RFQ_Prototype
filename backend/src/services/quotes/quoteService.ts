import {
  BASE_CURRENCY,
  BID_SCORE_WEIGHTS,
  EVALUATION_CRITERIA_VERSION,
} from "../../config/businessRules.js";
import { env } from "../../config/env.js";
import { withTransaction } from "../../db/_shared/index.js";
import { latestApprovalTask } from "../../db/approvals/approvalDb.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import { listEnquiriesForRfq } from "../../db/rfq/supplierMatchDb.js";
import { confirmQuoteRow, insertQuote, latestAward, listFxRates, listQuotes } from "../../db/quotes/quoteDb.js";
import { updateRfqStatus } from "../../db/rfq/rfqDb.js";
import type { AuthUser } from "../../types/auth.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../../types/audit.js";
import type { CompareInput, FxRate, Quote, QuoteInput } from "../../types/quotes.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { callModel } from "../ai/callModel.js";
import { RFQ_STATUSES } from "../rfq/rfqConstants.js";
import { isBarred, loadSourcingFacts, lockRfq, type SourcingFacts } from "../rfq/sourcingService.js";
import { z } from "zod";
import { awardSubject, cancelChangedAward } from "./awardService.js";
import { compareQuotes, pairKey } from "./comparison.js";
import { readQuote } from "./quoteReading.js";

/** The newest revision from each supplier. */
export const currentQuotes = (quotes: Quote[]) =>
  quotes.filter((quote, index) => quotes.findIndex((row) => row.enquiryId === quote.enquiryId) === index);

/** Why a supplier may not get a line, for every quoted pair that is not allowed. */
const barredPairs = (facts: SourcingFacts, quotes: Quote[]) => {
  const barred: Record<string, string> = {};
  for (const line of facts.lines) {
    for (const { supplierId } of quotes) {
      const result = facts.resultFor(line.id, supplierId);
      if (!result) barred[pairKey(line.id, supplierId)] = "Supplier not checked for this line.";
      else if (isBarred(facts, line.id, supplierId)) {
        const reasons = result.reasons.filter((row) => row.result === "BLOCKED").map((row) => row.message);
        barred[pairKey(line.id, supplierId)] = `Supplier blocked: ${reasons.join(" ")}`;
      }
    }
  }
  return barred;
};

/** What a comparison is worked out from. Pass saved rates to repeat an earlier one. */
export const loadCompareInput = async (rfqId: number, savedRates?: FxRate[]) => {
  const facts = await loadSourcingFacts(rfqId);
  const quotes = currentQuotes(await listQuotes(rfqId)).filter((quote) => quote.status === "CONFIRMED");
  const input: CompareInput = {
    criteriaVersion: EVALUATION_CRITERIA_VERSION,
    baseCurrency: BASE_CURRENCY,
    weights: BID_SCORE_WEIGHTS,
    rates: savedRates ?? (await listFxRates()),
    lines: facts.lines.map((line) => ({
      id: line.id,
      item: line.customerItemNumber,
      description: line.description,
      quantity: line.quantity,
      unit: line.unitOfMeasure,
    })),
    quotes,
    barred: barredPairs(facts, quotes),
  };
  return { facts, input };
};

export const getQuotesView = async (rfqId: number) => {
  const [enquiries, quotes, { input }, awardTask] = await Promise.all([
    listEnquiriesForRfq(rfqId),
    listQuotes(rfqId),
    loadCompareInput(rfqId),
    latestApprovalTask("AWARD", awardSubject(rfqId)),
  ]);
  // A submitted award shows the scores it was based on, not today's.
  const award =
    awardTask?.status === "PENDING" || awardTask?.status === "APPROVED" ? await latestAward(rfqId) : undefined;
  return {
    baseCurrency: BASE_CURRENCY,
    rates: input.rates,
    lines: input.lines,
    quotes: currentQuotes(quotes).map((quote) => ({
      ...quote,
      revisions: quotes.filter((row) => row.enquiryId === quote.enquiryId).length,
    })),
    /** Suppliers that were asked and have no quote yet. */
    waiting: enquiries
      .filter((row) => row.status === "SENT" && !quotes.some((quote) => quote.enquiryId === row.id))
      .map(({ id, supplierName }) => ({ enquiryId: id, supplierName })),
    comparison: award?.result ?? (input.quotes.length ? compareQuotes(input) : null),
    award: awardTask ?? null,
  };
};

const auditQuote = (action: "QUOTE_ADDED" | "QUOTE_CONFIRMED", rfqId: number, id: number, actorId: number | null, data: Record<string, unknown>) =>
  recordAudit({ actorId, action: AUDIT_ACTIONS[action], entityType: AUDIT_ENTITIES.QUOTE, entityId: id, rfqId, data });

const requireEnquiry = async (rfqId: number, enquiryId: number) => {
  const enquiry = (await listEnquiriesForRfq(rfqId)).find((row) => row.id === enquiryId);
  if (enquiry?.status === "SENT") return enquiry;
  throw AppError(HTTP_STATUS.NOT_FOUND, "No enquiry was sent to this supplier.", { code: "ENQUIRY_NOT_FOUND" });
};

/** Reads the quote in a reply. Nothing is saved when it holds no price. */
export const addQuoteFromReply = async (rfqId: number, enquiryId: number, replyId: number) => {
  const [enquiry, facts] = await Promise.all([requireEnquiry(rfqId, enquiryId), loadSourcingFacts(rfqId)]);
  if (facts.rfq.status === RFQ_STATUSES.COMPLETED || facts.rfq.status === RFQ_STATUSES.CLOSED) return;
  const read = await readQuote(
    rfqId,
    replyId,
    enquiry.items.map((item) => ({
      lineItemId: item.lineItemId,
      item: item.customerItemNumber,
      description: item.productName || (facts.lines.find((line) => line.id === item.lineItemId)?.description ?? ""),
    })),
  );
  if (!read) return;
  await withTransaction(async () => {
    await lockRfq(rfqId);
    const { sourceName, ...input } = read;
    const id = await insertQuote({ rfqId, enquiryId, supplierId: enquiry.supplierId, replyId, sourceName }, input);
    await auditQuote("QUOTE_ADDED", rfqId, id, null, { enquiryId, replyId, sourceName });
    await cancelChangedAward(rfqId, null);
  });
};

/** An empty quote for the buyer to fill in, for example after a phone call. */
export const addQuoteByHand = async (rfqId: number, enquiryId: number, user: AuthUser) => {
  const enquiry = await requireEnquiry(rfqId, enquiryId);
  await withTransaction(async () => {
    await lockRfq(rfqId);
    const id = await insertQuote(
      { rfqId, enquiryId, supplierId: enquiry.supplierId, replyId: null, sourceName: "Typed by hand" },
      {
        currency: "", validUntil: null, deliveryTerms: "", paymentTerms: "", freight: null, taxes: null, exclusions: "",
        lines: enquiry.items.map((item) => ({
          lineItemId: item.lineItemId, unitPrice: null, quantity: null, unit: item.unitOfMeasure,
          leadTimeDays: null, deviation: "", compliant: null, sourceText: "",
        })),
      },
    );
    await auditQuote("QUOTE_ADDED", rfqId, id, user.sub, { enquiryId, byHand: true });
    await cancelChangedAward(rfqId, user.sub);
  });
};

/** The buyer checked the quote. Only confirmed quotes are compared. */
export const confirmQuote = (rfqId: number, quoteId: number, input: QuoteInput, user: AuthUser) =>
  withTransaction(async () => {
    await lockRfq(rfqId);
    const quote = currentQuotes(await listQuotes(rfqId)).find((row) => row.id === quoteId);
    if (!quote) {
      throw AppError(HTTP_STATUS.NOT_FOUND, "Quote not found, or a newer one replaced it.", { code: "QUOTE_NOT_FOUND" });
    }
    const { lines } = await loadSourcingFacts(rfqId);
    if (input.lines.some((row) => !lines.some((line) => line.id === row.lineItemId))) {
      throw AppError(HTTP_STATUS.BAD_REQUEST, "A line is not on this RFQ.", { code: "LINE_ITEM_NOT_FOUND" });
    }
    await confirmQuoteRow(quoteId, input, user.sub);
    await auditQuote("QUOTE_CONFIRMED", rfqId, quoteId, user.sub, { before: quote, after: input });
    await updateRfqStatus(rfqId, RFQ_STATUSES.SUPPLIER_SELECTION, user.sub);
    await cancelChangedAward(rfqId, user.sub);
  });

/** Puts the computed ranking into words. The model gets results only and changes none. */
export const explainRanking = async (rfqId: number): Promise<string> => {
  const { comparison } = await getQuotesView(rfqId);
  const facts = (comparison?.lines ?? []).map((line) => {
    const offers = line.offers.map((offer) =>
      offer.rank
        ? `${offer.supplierName} ranks ${offer.rank} with ${offer.score} points, landed cost ${offer.landedCost} ${BASE_CURRENCY} and lead time ${offer.leadTimeDays === null ? "not stated" : `${offer.leadTimeDays} days`}`
        : `${offer.supplierName} is not scored because: ${offer.leftOut.replace(/\.$/, "")}`,
    );
    return `Line ${line.item} (${line.description}): ${offers.join("; ")}`;
  });
  if (!env.anthropicApiKey || !facts.length) return "";
  const { data } = await callModel({
    purpose: "ranking_explanation",
    promptVersion: "2026-12-29.1",
    model: env.anthropicModel,
    maxTokens: 4000,
    effort: "low",
    rfqId,
    output: { schema: z.string().max(6000) },
    content: [
      "Explain this bid ranking to a buyer in a few short sentences. Use only the results below. Do not change, recompute or question a score, and do not recommend anything else.",
      `Points: up to ${BID_SCORE_WEIGHTS.landedCost} for landed cost and ${BID_SCORE_WEIGHTS.leadTime} for lead time.`,
      `Results:\n${facts.join("\n")}`,
    ].join("\n\n"),
  });
  return data ?? "";
};
