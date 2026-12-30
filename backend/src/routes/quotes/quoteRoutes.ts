import { Router } from "express";
import {
  handleAddQuote,
  handleAddRate,
  handleAuditCsv,
  handleConfirmQuote,
  handleDashboard,
  handleEvidencePack,
  handleExplainRanking,
  handleGetQuotes,
  handleListRates,
  handleSubmitAward,
} from "../../controllers/quotes/quoteController.js";
import { requireAdminOrSuperAdmin, requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../validators/_shared/index.js";
import {
  addQuoteSchema,
  awardSchema,
  fxRateSchema,
  quoteParamsSchema,
  quoteSchema,
} from "../../validators/quotes/quoteValidators.js";
import { rfqIdParamsSchema } from "../../validators/rfq/rfqValidators.js";

/** Quotes, comparison, award, exchange rates and reports. */
export const quoteRouter = Router();
const onRfq = validate({ params: rfqIdParamsSchema });

quoteRouter.get("/dashboard", requireAuth, handleDashboard);
quoteRouter.get("/fx-rates", requireAdminOrSuperAdmin, handleListRates);
quoteRouter.post("/fx-rates", requireAdminOrSuperAdmin, validate({ body: fxRateSchema }), handleAddRate);

quoteRouter.get("/rfqs/:id/quotes", requireAuth, onRfq, handleGetQuotes);
quoteRouter.post("/rfqs/:id/quotes", requireAuth, validate({ params: rfqIdParamsSchema, body: addQuoteSchema }), handleAddQuote);
quoteRouter.put(
  "/rfqs/:id/quotes/:quoteId",
  requireAuth,
  validate({ params: quoteParamsSchema, body: quoteSchema }),
  handleConfirmQuote,
);
quoteRouter.post("/rfqs/:id/comparison/explain", requireAuth, onRfq, handleExplainRanking);
quoteRouter.post("/rfqs/:id/award", requireAuth, validate({ params: rfqIdParamsSchema, body: awardSchema }), handleSubmitAward);
quoteRouter.get("/rfqs/:id/audit.csv", requireAuth, onRfq, handleAuditCsv);
quoteRouter.get("/rfqs/:id/evidence-pack", requireAuth, onRfq, handleEvidencePack);
