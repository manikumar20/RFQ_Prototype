import { Router } from "express";
import {
  handleCorrectField,
  handleDownloadRawEmail,
  handleExtractRfqDocument,
  handleGetSpecReview,
  handleRequestClarification,
  handleVerifyFields,
  handleAssignRfq,
  handleAssignRfqs,
  handleAddLineSupplierMatch,
  handleConfirmLineProductMatch,
  handleConfirmLineSupplierMatch,
  handleSetSupplierSelection,
  handleCreateLineSupplier,
  handleCreateLineItem,
  handleCreateSupplierEnquiries,
  handleSendSupplierEnquiries,
  handleStartProductMatching,
  handleCreateRfq,
  handleDeleteLineItem,
  handleDeleteRfq,
  handleDeleteRfqDocument,
  handleDeleteRfqDocumentGroup,
  handleDownloadRfqDocument,
  handleExtractEmailBody,
  handleGetRfq,
  handleSetRfqOutcome,
  handleListRfqs,
  handleChooseRfqTemplate,
  handlePreviewSupplierEnquiries,
  handleSetLineItemActive,
  handleUpdateLineItem,
  handleUpdateRfq,
  handleUploadRfqDocument,
  handleUploadRfqDocumentGroup,
} from "../../controllers/rfq/rfqController.js";
import {
  handleCheckSourcing,
  handleEnquiryTerms,
  handleFieldException,
  handleGetSourcing,
  handleSubmitEnquiries,
  handleSubmitShortlist,
  handleSupplierException,
} from "../../controllers/rfq/sourcingController.js";
import {
  uploadRfqDocumentFile,
  uploadRfqDocumentGroupFiles,
} from "../../middleware/rfqDocumentUpload.js";
import {
  requireAdminOrSuperAdmin,
  requireAuth,
} from "../../middleware/auth.middleware.js";
import { validate } from "../../validators/_shared/index.js";
import {
  clarificationSchema,
  correctFieldSchema,
  rfqSnapshotParamsSchema,
  verifyFieldsSchema,
  assignRfqSchema,
  assignRfqsSchema,
  confirmProductMatchSchema,
  enquiryIdsSchema,
  enquiryTermsSchema,
  fieldExceptionSchema,
  supplierExceptionSchema,
  supplierIdBodySchema,
  supplierSelectionBodySchema,
  lineItemActiveSchema,
  listRfqsQuerySchema,
  emailBodySchema,
  rfqFormSchema,
  rfqOutcomeSchema,
  rfqDocumentGroupParamsSchema,
  rfqIdParamsSchema,
  rfqLineItemParamsSchema,
  rfqLineItemSchema,
} from "../../validators/rfq/rfqValidators.js";
import {
  rfqDocumentParamsSchema,
  supplierFormSchema,
} from "../../validators/masters/mastersValidators.js";
import { rfqTemplateSchema } from "../../validators/templates/templateValidators.js";

export const rfqRouter = Router();

rfqRouter.get(
  "/",
  requireAuth,
  validate({ query: listRfqsQuerySchema }),
  handleListRfqs,
);

rfqRouter.post(
  "/",
  requireAdminOrSuperAdmin,
  validate({ body: rfqFormSchema }),
  handleCreateRfq,
);

rfqRouter.post(
  "/assign",
  requireAdminOrSuperAdmin,
  validate({ body: assignRfqsSchema }),
  handleAssignRfqs,
);

rfqRouter.get(
  "/:id",
  requireAuth,
  validate({ params: rfqIdParamsSchema }),
  handleGetRfq,
);

rfqRouter.put(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: rfqIdParamsSchema, body: rfqFormSchema }),
  handleUpdateRfq,
);

rfqRouter.patch(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: rfqIdParamsSchema, body: rfqFormSchema }),
  handleUpdateRfq,
);

rfqRouter.post(
  "/:id/outcome",
  requireAdminOrSuperAdmin,
  validate({ params: rfqIdParamsSchema, body: rfqOutcomeSchema }),
  handleSetRfqOutcome,
);

rfqRouter.delete(
  "/:id",
  requireAdminOrSuperAdmin,
  validate({ params: rfqIdParamsSchema }),
  handleDeleteRfq,
);

rfqRouter.post(
  "/:id/assign",
  requireAdminOrSuperAdmin,
  validate({ params: rfqIdParamsSchema, body: assignRfqSchema }),
  handleAssignRfq,
);

rfqRouter.post(
  "/:id/line-items",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: rfqLineItemSchema }),
  handleCreateLineItem,
);

rfqRouter.put(
  "/:id/line-items/:lineItemId",
  requireAuth,
  validate({ params: rfqLineItemParamsSchema, body: rfqLineItemSchema }),
  handleUpdateLineItem,
);

rfqRouter.patch(
  "/:id/line-items/:lineItemId",
  requireAuth,
  validate({ params: rfqLineItemParamsSchema, body: rfqLineItemSchema }),
  handleUpdateLineItem,
);

rfqRouter.put(
  "/:id/template",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: rfqTemplateSchema }),
  handleChooseRfqTemplate,
);

rfqRouter.patch(
  "/:id/line-items/:lineItemId/active",
  requireAuth,
  validate({ params: rfqLineItemParamsSchema, body: lineItemActiveSchema }),
  handleSetLineItemActive,
);

rfqRouter.post(
  "/:id/product-match/start",
  requireAuth,
  validate({ params: rfqIdParamsSchema }),
  handleStartProductMatching,
);

rfqRouter.post(
  "/:id/line-items/:lineItemId/product-match/confirm",
  requireAuth,
  validate({
    params: rfqLineItemParamsSchema,
    body: confirmProductMatchSchema,
  }),
  handleConfirmLineProductMatch,
);

rfqRouter.post(
  "/:id/line-items/:lineItemId/supplier-match/confirm",
  requireAuth,
  validate({
    params: rfqLineItemParamsSchema,
    body: supplierIdBodySchema,
  }),
  handleConfirmLineSupplierMatch,
);

// New supplier from the Suppliers tab: created, linked to the line's product
// and ticked on the line. Anyone working the RFQ (the service checks access);
// the Suppliers master itself stays admin only.
rfqRouter.post(
  "/:id/line-items/:lineItemId/suppliers",
  requireAuth,
  validate({
    params: rfqLineItemParamsSchema,
    body: supplierFormSchema,
  }),
  handleCreateLineSupplier,
);

// Tick or untick one supplier on many lines at once; packs rebuilt once.
rfqRouter.put(
  "/:id/supplier-selection",
  requireAuth,
  validate({
    params: rfqIdParamsSchema,
    body: supplierSelectionBodySchema,
  }),
  handleSetSupplierSelection,
);

rfqRouter.post(
  "/:id/line-items/:lineItemId/supplier-match",
  requireAuth,
  validate({
    params: rfqLineItemParamsSchema,
    body: supplierIdBodySchema,
  }),
  handleAddLineSupplierMatch,
);

rfqRouter.post(
  "/:id/enquiries",
  requireAuth,
  validate({ params: rfqIdParamsSchema }),
  handleCreateSupplierEnquiries,
);

rfqRouter.get(
  "/:id/enquiries/preview",
  requireAuth,
  validate({ params: rfqIdParamsSchema }),
  handlePreviewSupplierEnquiries,
);

// Eligibility, approvals, enquiry versions and delivery of one RFQ.
rfqRouter.get(
  "/:id/sourcing",
  requireAuth,
  validate({ params: rfqIdParamsSchema }),
  handleGetSourcing,
);

rfqRouter.post(
  "/:id/sourcing/check",
  requireAuth,
  validate({ params: rfqIdParamsSchema }),
  handleCheckSourcing,
);

rfqRouter.post(
  "/:id/shortlist/submit",
  requireAuth,
  validate({ params: rfqIdParamsSchema }),
  handleSubmitShortlist,
);

rfqRouter.post(
  "/:id/exceptions/supplier",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: supplierExceptionSchema }),
  handleSupplierException,
);

rfqRouter.post(
  "/:id/exceptions/field",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: fieldExceptionSchema }),
  handleFieldException,
);

rfqRouter.put(
  "/:id/enquiries/terms",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: enquiryTermsSchema }),
  handleEnquiryTerms,
);

rfqRouter.post(
  "/:id/enquiries/submit",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: enquiryIdsSchema }),
  handleSubmitEnquiries,
);

rfqRouter.post(
  "/:id/enquiries/send",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: enquiryIdsSchema }),
  handleSendSupplierEnquiries,
);

rfqRouter.delete(
  "/:id/line-items/:lineItemId",
  requireAuth,
  validate({ params: rfqLineItemParamsSchema }),
  handleDeleteLineItem,
);

rfqRouter.post(
  "/:id/email-body",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: emailBodySchema }),
  handleExtractEmailBody,
);

rfqRouter.post(
  "/:id/documents",
  requireAuth,
  validate({ params: rfqIdParamsSchema }),
  uploadRfqDocumentFile,
  handleUploadRfqDocument,
);

rfqRouter.get(
  "/:id/documents/:documentId/download",
  requireAuth,
  validate({ params: rfqDocumentParamsSchema }),
  handleDownloadRfqDocument,
);

// Reads a document that failed, or that came with a follow-up email.
rfqRouter.post(
  "/:id/documents/:documentId/extract",
  requireAuth,
  validate({ params: rfqDocumentParamsSchema }),
  handleExtractRfqDocument,
);

rfqRouter.get(
  "/:id/sources/:snapshotId/email",
  requireAuth,
  validate({ params: rfqSnapshotParamsSchema }),
  handleDownloadRawEmail,
);

rfqRouter.get(
  "/:id/spec-review",
  requireAuth,
  validate({ params: rfqIdParamsSchema }),
  handleGetSpecReview,
);

rfqRouter.post(
  "/:id/spec-review/verify",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: verifyFieldsSchema }),
  handleVerifyFields,
);

rfqRouter.post(
  "/:id/spec-review/correct",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: correctFieldSchema }),
  handleCorrectField,
);

rfqRouter.post(
  "/:id/spec-review/clarification",
  requireAuth,
  validate({ params: rfqIdParamsSchema, body: clarificationSchema }),
  handleRequestClarification,
);

rfqRouter.delete(
  "/:id/documents/:documentId",
  requireAuth,
  validate({ params: rfqDocumentParamsSchema }),
  handleDeleteRfqDocument,
);

rfqRouter.post(
  "/:id/documents/group",
  requireAuth,
  validate({ params: rfqIdParamsSchema }),
  uploadRfqDocumentGroupFiles,
  handleUploadRfqDocumentGroup,
);

rfqRouter.delete(
  "/:id/documents/group/:groupId",
  requireAuth,
  validate({ params: rfqDocumentGroupParamsSchema }),
  handleDeleteRfqDocumentGroup,
);
