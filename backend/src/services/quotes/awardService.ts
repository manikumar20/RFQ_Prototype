import { withTransaction } from "../../db/_shared/index.js";
import { insertAward, latestAward, setAwardTask, type Award } from "../../db/quotes/quoteDb.js";
import { updateRfqStatus } from "../../db/rfq/rfqDb.js";
import type { ApprovalPayload, ApprovalTask } from "../../types/approvals.js";
import type { AuthUser } from "../../types/auth.js";
import type { Allocation, CompareInput, Comparison } from "../../types/quotes.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { cancelIfChanged, requestApproval } from "../approvals/approvalService.js";
import { stopSourcing } from "../rfq/enquiryService.js";
import { RFQ_STATUSES } from "../rfq/rfqConstants.js";
import { lockRfq, supplierExceptionSubject, type SourcingFacts } from "../rfq/sourcingService.js";
import { compareQuotes } from "./comparison.js";
import { loadCompareInput } from "./quoteService.js";

export const awardSubject = (rfqId: number) => `rfq:${rfqId}`;

const refuse = (message: string, code: string) => AppError(HTTP_STATUS.BAD_REQUEST, message, { code });

/**
 * What the approver agrees to. Throws when the award breaks a rule: only a
 * scored offer can win, and any choice but the best needs a reason.
 */
const awardPayload = (
  facts: SourcingFacts,
  input: CompareInput,
  comparison: Comparison,
  allocations: Allocation[],
): ApprovalPayload & { total: number } => {
  if (!allocations.length) throw refuse("Choose a supplier for at least one line.", "AWARD_EMPTY");
  if (new Set(allocations.map((row) => row.lineItemId)).size !== allocations.length) {
    throw refuse("Each line goes to one supplier.", "AWARD_LINE_TWICE");
  }
  const chosen = allocations.map(({ lineItemId, supplierId, reason }) => {
    const line = comparison.lines.find((row) => row.id === lineItemId);
    const offer = line?.offers.find((row) => row.supplierId === supplierId);
    if (!line || !offer) throw refuse("This supplier has no confirmed quote for the line.", "OFFER_NOT_FOUND");
    if (offer.score === null) {
      throw refuse(`${offer.supplierName} cannot get line ${line.item}. ${offer.leftOut}`, "OFFER_NOT_ALLOWED");
    }
    const best = line.offers[0]!;
    if (offer.rank !== 1 && !reason.trim()) {
      throw refuse(`Say why line ${line.item} does not go to ${best.supplierName}, which scored best.`, "REASON_REQUIRED");
    }
    return {
      lineItemId,
      item: line.item,
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      supplierId,
      supplierName: offer.supplierName,
      quoteId: offer.quoteId,
      unitPrice: offer.unitPrice,
      currency: offer.currency,
      landedCost: offer.landedCost!,
      leadTimeDays: offer.leadTimeDays,
      score: offer.score,
      best: offer.rank === 1 ? null : { supplierName: best.supplierName, landedCost: best.landedCost, score: best.score },
      reason: reason.trim(),
      exceptionTaskId:
        [...facts.exceptions.values()].find(
          (task) => task.subject === supplierExceptionSubject(lineItemId, supplierId),
        )?.id ?? null,
    };
  });
  const open = comparison.lines.filter((line) => !allocations.some((row) => row.lineItemId === line.id));
  const forgotten = open.find((line) => line.offers.some((offer) => offer.score !== null));
  if (forgotten) throw refuse(`Choose a supplier for line ${forgotten.item}.`, "AWARD_LINE_MISSING");
  return {
    baseCurrency: input.baseCurrency,
    total: Math.round(chosen.reduce((sum, row) => sum + row.landedCost, 0) * 100) / 100,
    criteriaVersion: input.criteriaVersion,
    rates: input.rates
      .filter((rate) => chosen.some((row) => row.currency === rate.currency))
      .map(({ currency, rate, rateDate, source }) => ({ currency, rate, rateDate, source })),
    allocations: chosen,
    /** No supplier could be chosen for these. */
    notAwarded: open.map(({ item, description }) => ({ item, description })),
  };
};

export const submitAward = (rfqId: number, allocations: Allocation[], user: AuthUser): Promise<ApprovalTask> =>
  withTransaction(async () => {
    await lockRfq(rfqId);
    const { facts, input } = await loadCompareInput(rfqId);
    const result = compareQuotes(input);
    const payload = awardPayload(facts, input, result, allocations);
    const awardId = await insertAward(rfqId, allocations, input, result, user.sub);
    const task = await requestApproval({
      rfqId,
      scope: "AWARD",
      subject: awardSubject(rfqId),
      title: `Award of ${facts.rfq.internalId} for ${payload.total.toFixed(2)} ${input.baseCurrency}`,
      payload,
      facts: {
        categories: [...new Set(allocations.flatMap((row) => facts.categories.get(row.lineItemId) ?? []))],
        value: { amount: payload.total, currency: input.baseCurrency },
      },
      // Whoever confirmed a quote had a hand in its numbers.
      preparerIds: input.quotes.flatMap((quote) => quote.confirmedBy ?? []),
      user,
    });
    await setAwardTask(awardId, task.id);
    return task;
  });

/** The submitted award with today's quotes and supplier checks, at the rates it was made with. */
const payloadNow = async (rfqId: number, award: Award): Promise<ApprovalPayload | null> => {
  const { facts, input } = await loadCompareInput(rfqId, award.input.rates);
  const fixed = { ...input, weights: award.input.weights, criteriaVersion: award.input.criteriaVersion };
  try {
    return awardPayload(facts, fixed, compareQuotes(fixed), award.allocations);
  } catch {
    return null;
  }
};

export const currentAwardPayload = async (task: ApprovalTask) => {
  const award = await latestAward(task.rfqId);
  return award ? payloadNow(task.rfqId, award) : null;
};

/** Call after a quote changes. */
export const cancelChangedAward = async (rfqId: number, actorId: number | null) => {
  const award = await latestAward(rfqId);
  if (award) {
    await cancelIfChanged("AWARD", awardSubject(rfqId), await payloadNow(rfqId, award), actorId);
  }
};

/** An approved award finishes the RFQ. */
export const applyAwardDecision = async (task: ApprovalTask, approved: boolean, user: AuthUser) => {
  if (!approved) return;
  await stopSourcing(task.rfqId, "The RFQ was awarded.", user);
  await updateRfqStatus(task.rfqId, RFQ_STATUSES.COMPLETED, user.sub);
};
