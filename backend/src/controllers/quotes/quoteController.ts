import type { Request, Response } from "express";
import { BASE_CURRENCY } from "../../config/businessRules.js";
import { withTransaction } from "../../db/_shared/index.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import { insertFxRate, listFxRates } from "../../db/quotes/quoteDb.js";
import { getAuthUser } from "../../middleware/auth.middleware.js";
import { submitAward } from "../../services/quotes/awardService.js";
import { addQuoteByHand, confirmQuote, explainRanking, getQuotesView } from "../../services/quotes/quoteService.js";
import { getDashboard } from "../../services/reports/dashboardService.js";
import { auditCsv, evidencePack } from "../../services/reports/evidencePack.js";
import { assertRfqOpen, requireAccessibleRfq } from "../../services/rfq/rfqService.js";
import type { AuthUser } from "../../types/auth.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../../types/audit.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";

/** Changes an open RFQ and answers with the quotes screen. */
const change =
  (action: (rfqId: number, user: AuthUser, request: Request) => Promise<unknown>) =>
  async (request: Request, response: Response) => {
    const user = getAuthUser(request);
    const rfq = await requireAccessibleRfq(Number(request.params.id), user);
    assertRfqOpen(rfq);
    await action(rfq.id, user, request);
    response.json(await getQuotesView(rfq.id));
  };

export const handleGetQuotes = async (request: Request, response: Response) => {
  const rfq = await requireAccessibleRfq(Number(request.params.id), getAuthUser(request));
  response.json(await getQuotesView(rfq.id));
};
export const handleAddQuote = change((rfqId, user, request) => addQuoteByHand(rfqId, request.body.enquiryId, user));
export const handleConfirmQuote = change((rfqId, user, request) =>
  confirmQuote(rfqId, Number(request.params.quoteId), request.body, user),
);
export const handleSubmitAward = change((rfqId, user, request) => submitAward(rfqId, request.body.allocations, user));

export const handleExplainRanking = async (request: Request, response: Response) => {
  const rfq = await requireAccessibleRfq(Number(request.params.id), getAuthUser(request));
  response.json({ text: await explainRanking(rfq.id) });
};

export const handleAuditCsv = async (request: Request, response: Response) => {
  const rfq = await requireAccessibleRfq(Number(request.params.id), getAuthUser(request));
  response.attachment(`${rfq.internalId}-audit.csv`).type("text/csv").send(`\uFEFF${await auditCsv(rfq.id)}`);
};

export const handleEvidencePack = async (request: Request, response: Response) => {
  const rfq = await requireAccessibleRfq(Number(request.params.id), getAuthUser(request));
  response.attachment(`${rfq.internalId}-evidence.zip`).send(await evidencePack(rfq.id));
};

export const handleDashboard = async (request: Request, response: Response) => {
  response.json(await getDashboard(getAuthUser(request)));
};

const rates = async () => ({ baseCurrency: BASE_CURRENCY, items: await listFxRates() });

export const handleListRates = async (_request: Request, response: Response) => {
  response.json(await rates());
};

export const handleAddRate = async (request: Request, response: Response) => {
  if (request.body.currency === BASE_CURRENCY) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, `${BASE_CURRENCY} is the base currency and needs no rate.`, { code: "BASE_CURRENCY" });
  }
  const user = getAuthUser(request);
  await withTransaction(async () => {
    const id = await insertFxRate(request.body, user.sub);
    await recordAudit({
      actorId: user.sub, action: AUDIT_ACTIONS.FX_RATE_ADDED, entityType: AUDIT_ENTITIES.FX_RATE, entityId: id, data: request.body,
    });
  });
  response.json(await rates());
};
