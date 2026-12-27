import { Router } from "express";
import {
  requireAuth,
  requireSuperAdmin,
} from "../../middleware/auth.middleware.js";
import {
  handleRfqMailboxCheck,
  handleRfqMailboxConnect,
  handleRfqMailboxDisconnect,
  handleRfqMailboxEmails,
  handleRfqMailboxStatus,
  handleMicrosoftCallback,
  handleMicrosoftConnect,
  handleMicrosoftDisconnect,
  handleMicrosoftStatus,
} from "../../controllers/mail/mailController.js";

export const mailRouter = Router();

mailRouter.get("/microsoft/callback", handleMicrosoftCallback);
mailRouter.get("/microsoft/status", requireAuth, handleMicrosoftStatus);
mailRouter.get("/microsoft/connect", requireAuth, handleMicrosoftConnect);
mailRouter.delete("/microsoft", requireAuth, handleMicrosoftDisconnect);

// Common RFQ mailbox (Incoming RFQs, Super Admin only). Its emails become RFQs.
mailRouter.get("/rfq-mailbox", requireSuperAdmin, handleRfqMailboxStatus);
mailRouter.get(
  "/rfq-mailbox/connect/:provider",
  requireSuperAdmin,
  handleRfqMailboxConnect,
);
mailRouter.delete("/rfq-mailbox", requireSuperAdmin, handleRfqMailboxDisconnect);
mailRouter.post("/rfq-mailbox/check", requireSuperAdmin, handleRfqMailboxCheck);
mailRouter.get("/rfq-mailbox/emails", requireSuperAdmin, handleRfqMailboxEmails);
