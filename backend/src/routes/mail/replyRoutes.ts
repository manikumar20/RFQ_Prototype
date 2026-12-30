import { Router } from "express";
import {
  handleDismissReply,
  handleDownloadReplyFile,
  handleLinkReply,
  handleListTriage,
} from "../../controllers/mail/replyController.js";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../validators/_shared/index.js";
import {
  dismissReplySchema,
  linkReplySchema,
  replyIdParamsSchema,
} from "../../validators/mail/replyValidators.js";

/** Supplier replies the app could not place. Users see their own mailbox only. */
export const replyRouter = Router();

replyRouter.get("/triage", requireAuth, handleListTriage);
replyRouter.post(
  "/triage/:id/link",
  requireAuth,
  validate({ params: replyIdParamsSchema, body: linkReplySchema }),
  handleLinkReply,
);
replyRouter.post(
  "/triage/:id/dismiss",
  requireAuth,
  validate({ params: replyIdParamsSchema, body: dismissReplySchema }),
  handleDismissReply,
);
replyRouter.get(
  "/attachments/:id/download",
  requireAuth,
  validate({ params: replyIdParamsSchema }),
  handleDownloadReplyFile,
);
