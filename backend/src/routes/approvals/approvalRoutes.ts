import { Router } from "express";
import {
  handleDecideApproval,
  handleListApprovals,
  handleListPolicies,
  handleRemovePolicy,
  handleSavePolicy,
  handleWorkCounts,
} from "../../controllers/approvals/approvalController.js";
import { requireAuth, requireSuperAdmin } from "../../middleware/auth.middleware.js";
import { validate } from "../../validators/_shared/index.js";
import {
  approvalIdParamsSchema,
  decisionSchema,
  listApprovalsQuerySchema,
  policyKeyParamsSchema,
  policySchema,
} from "../../validators/approvals/approvalValidators.js";

export const approvalRouter = Router();

approvalRouter.get(
  "/",
  requireAuth,
  validate({ query: listApprovalsQuerySchema }),
  handleListApprovals,
);
approvalRouter.get("/counts", requireAuth, handleWorkCounts);

// Who approves what. Only a Super Admin may see or change it.
approvalRouter.get("/policies", requireSuperAdmin, handleListPolicies);
approvalRouter.put(
  "/policies",
  requireSuperAdmin,
  validate({ body: policySchema }),
  handleSavePolicy,
);
approvalRouter.delete(
  "/policies/:policyKey",
  requireSuperAdmin,
  validate({ params: policyKeyParamsSchema }),
  handleRemovePolicy,
);

// Any signed-in user may call this; the service checks the authority.
approvalRouter.post(
  "/:id/decision",
  requireAuth,
  validate({ params: approvalIdParamsSchema, body: decisionSchema }),
  handleDecideApproval,
);
