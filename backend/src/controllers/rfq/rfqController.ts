import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth.middleware.js";
import { rfqDocumentUploadRoot } from "../../middleware/rfqDocumentUpload.js";
import { storedFilePath } from "../../services/rfq/documentFiles.js";
import type { FieldRef } from "../../services/rfq/specReviewService.js";
import {
  correctRfqField,
  extractRfqDocument,
  getRawEmailFile,
  getSpecReview,
  requestRfqClarification,
  verifyRfqFields,
  addLineItem,
  addRfqDocument,
  addRfqDocumentGroup,
  addRfqEmailBody,
  addRfqLineSupplierMatch,
  chooseRfqTemplate,
  confirmRfqLineProductMatch,
  previewRfqSupplierEnquiries,
  confirmRfqLineSupplierMatch,
  setRfqSupplierSelection,
  createRfqLineSupplier,
  createRfqSupplierEnquiries,
  sendRfqSupplierEnquiries,
  startRfqProductMatching,
  assignRfqsToUser,
  assignRfqToUser,
  createRfqForm,
  getRfqDocumentFile,
  getRfqForUser,
  listRfqsForUser,
  removeLineItem,
  removeRfq,
  removeRfqDocument,
  removeRfqDocumentGroup,
  saveLineItem,
  setRfqLineItemActive,
  setRfqOutcome,
  updateRfqForm,
} from "../../services/rfq/rfqService.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import type { SupplierInput } from "../../types/masters.js";
import type {
  RfqHeaderInput,
  RfqLineItemInput,
  RfqListQuery,
  RfqOutcomeStatus,
} from "../../types/rfq.js";

export const handleListRfqs = async (request: Request, response: Response) => {
  const result = await listRfqsForUser(
    request.query as RfqListQuery,
    getAuthUser(request),
  );
  response.json(result);
};

export const handleCreateRfq = async (request: Request, response: Response) => {
  const result = await createRfqForm(
    request.body as RfqHeaderInput,
    getAuthUser(request),
  );
  response.status(result.created ? HTTP_STATUS.CREATED : HTTP_STATUS.OK).json({
    ...result.rfq,
    created: result.created,
  });
};

export const handleGetRfq = async (request: Request, response: Response) => {
  const rfq = await getRfqForUser(
    Number(request.params.id),
    getAuthUser(request),
  );
  response.set("Cache-Control", "no-store, no-cache, must-revalidate");
  response.set("Pragma", "no-cache");
  response.json(rfq);
};

export const handleUpdateRfq = async (request: Request, response: Response) => {
  const updated = await updateRfqForm(
    Number(request.params.id),
    request.body as RfqHeaderInput,
    getAuthUser(request),
  );
  response.json(updated);
};

export const handleSetRfqOutcome = async (
  request: Request,
  response: Response,
) => {
  const { status } = request.body as { status: RfqOutcomeStatus };
  const updated = await setRfqOutcome(
    Number(request.params.id),
    status,
    getAuthUser(request),
  );
  response.json(updated);
};

export const handleDeleteRfq = async (request: Request, response: Response) => {
  await removeRfq(Number(request.params.id), getAuthUser(request));
  response.status(HTTP_STATUS.NO_CONTENT).send();
};

export const handleGetSpecReview = async (
  request: Request,
  response: Response,
) => {
  response.json(
    await getSpecReview(Number(request.params.id), getAuthUser(request)),
  );
};

export const handleVerifyFields = async (
  request: Request,
  response: Response,
) => {
  const { fields } = request.body as {
    fields: (FieldRef & { value: string })[];
  };
  response.json(
    await verifyRfqFields(
      Number(request.params.id),
      fields,
      getAuthUser(request),
    ),
  );
};

export const handleCorrectField = async (
  request: Request,
  response: Response,
) => {
  response.json(
    await correctRfqField(
      Number(request.params.id),
      request.body as FieldRef & { value?: unknown },
      getAuthUser(request),
    ),
  );
};

export const handleRequestClarification = async (
  request: Request,
  response: Response,
) => {
  response.json(
    await requestRfqClarification(
      Number(request.params.id),
      request.body as FieldRef & { note: string },
      getAuthUser(request),
    ),
  );
};

export const handleExtractRfqDocument = async (
  request: Request,
  response: Response,
) => {
  response.json(
    await extractRfqDocument(
      Number(request.params.id),
      Number(request.params.documentId),
      getAuthUser(request),
    ),
  );
};

export const handleDownloadRawEmail = async (
  request: Request,
  response: Response,
) => {
  const storedName = await getRawEmailFile(
    Number(request.params.id),
    Number(request.params.snapshotId),
    getAuthUser(request),
  );
  const filePath = storedFilePath(storedName);
  if (!fs.existsSync(filePath)) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "The original email is missing.", {
      code: "DOCUMENT_FILE_MISSING",
    });
  }
  response.download(filePath, "Original email.eml");
};

export const handleAssignRfqs = async (
  request: Request,
  response: Response,
) => {
  const { rfqIds, assignedUserId } = request.body as {
    rfqIds: number[];
    assignedUserId: number;
  };
  const result = await assignRfqsToUser(
    rfqIds,
    assignedUserId,
    getAuthUser(request).sub,
  );
  response.json(result);
};

export const handleAssignRfq = async (request: Request, response: Response) => {
  const { assignedUserId } = request.body as { assignedUserId: number | null };
  const updated = await assignRfqToUser(
    Number(request.params.id),
    assignedUserId,
    getAuthUser(request).sub,
  );
  response.json(updated);
};

export const handleCreateLineItem = async (
  request: Request,
  response: Response,
) => {
  const created = await addLineItem(
    Number(request.params.id),
    request.body as RfqLineItemInput,
    getAuthUser(request),
  );
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleUpdateLineItem = async (
  request: Request,
  response: Response,
) => {
  const updated = await saveLineItem(
    Number(request.params.id),
    Number(request.params.lineItemId),
    request.body as RfqLineItemInput,
    getAuthUser(request),
  );
  response.json(updated);
};

export const handlePreviewSupplierEnquiries = async (
  request: Request,
  response: Response,
) => {
  response.json(
    await previewRfqSupplierEnquiries(
      Number(request.params.id),
      getAuthUser(request),
    ),
  );
};

export const handleChooseRfqTemplate = async (
  request: Request,
  response: Response,
) => {
  const detail = await chooseRfqTemplate(
    Number(request.params.id),
    request.body as { templateId: number; reextract: boolean },
    getAuthUser(request),
  );
  response.json(detail);
};

export const handleSetLineItemActive = async (
  request: Request,
  response: Response,
) => {
  const detail = await setRfqLineItemActive(
    Number(request.params.id),
    Number(request.params.lineItemId),
    request.body as { isActive: boolean; reason?: string },
    getAuthUser(request),
  );
  response.json(detail);
};

export const handleStartProductMatching = async (
  request: Request,
  response: Response,
) => {
  const detail = await startRfqProductMatching(
    Number(request.params.id),
    getAuthUser(request),
  );
  response.json(detail);
};

export const handleConfirmLineProductMatch = async (
  request: Request,
  response: Response,
) => {
  const { optionIndex } = request.body as { optionIndex: number };
  const updated = await confirmRfqLineProductMatch(
    Number(request.params.id),
    Number(request.params.lineItemId),
    optionIndex,
    getAuthUser(request),
  );
  response.json(updated);
};

export const handleConfirmLineSupplierMatch = async (
  request: Request,
  response: Response,
) => {
  const { supplierId } = request.body as { supplierId: number };
  const updated = await confirmRfqLineSupplierMatch(
    Number(request.params.id),
    Number(request.params.lineItemId),
    supplierId,
    getAuthUser(request),
  );
  response.json(updated);
};

export const handleCreateLineSupplier = async (
  request: Request,
  response: Response,
) => {
  const result = await createRfqLineSupplier(
    Number(request.params.id),
    Number(request.params.lineItemId),
    request.body as SupplierInput,
    getAuthUser(request),
  );
  response.status(HTTP_STATUS.CREATED).json(result);
};

export const handleSetSupplierSelection = async (
  request: Request,
  response: Response,
) => {
  const input = request.body as {
    supplierId: number;
    lineItemIds: number[];
    selected: boolean;
  };
  response.json(
    await setRfqSupplierSelection(
      Number(request.params.id),
      input,
      getAuthUser(request),
    ),
  );
};

export const handleAddLineSupplierMatch = async (
  request: Request,
  response: Response,
) => {
  const { supplierId } = request.body as { supplierId: number };
  const updated = await addRfqLineSupplierMatch(
    Number(request.params.id),
    Number(request.params.lineItemId),
    supplierId,
    getAuthUser(request),
  );
  response.status(HTTP_STATUS.CREATED).json(updated);
};

export const handleCreateSupplierEnquiries = async (
  request: Request,
  response: Response,
) => {
  const detail = await createRfqSupplierEnquiries(
    Number(request.params.id),
    getAuthUser(request),
  );
  response.json(detail);
};

export const handleSendSupplierEnquiries = async (
  request: Request,
  response: Response,
) => {
  const { enquiryIds } = request.body as { enquiryIds: number[] };
  const detail = await sendRfqSupplierEnquiries(
    Number(request.params.id),
    getAuthUser(request),
    enquiryIds,
  );
  response.json(detail);
};

export const handleDeleteLineItem = async (
  request: Request,
  response: Response,
) => {
  await removeLineItem(
    Number(request.params.id),
    Number(request.params.lineItemId),
    getAuthUser(request),
  );
  response.status(HTTP_STATUS.NO_CONTENT).send();
};

export const handleUploadRfqDocument = async (
  request: Request,
  response: Response,
) => {
  const file = request.file;
  if (!file) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Choose a file.", {
      code: "FILE_REQUIRED",
    });
  }

  const created = await addRfqDocument(
    Number(request.params.id),
    {
      originalName: file.originalname,
      storedName: file.filename,
      mimeType: file.mimetype,
      path: file.path,
    },
    getAuthUser(request),
  );
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleExtractEmailBody = async (
  request: Request,
  response: Response,
) => {
  const { text } = request.body as { text: string };
  const created = await addRfqEmailBody(
    Number(request.params.id),
    text,
    getAuthUser(request),
  );
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleDownloadRfqDocument = async (
  request: Request,
  response: Response,
) => {
  const document = await getRfqDocumentFile(
    Number(request.params.id),
    Number(request.params.documentId),
    getAuthUser(request),
  );
  const filePath = path.join(rfqDocumentUploadRoot, document.storedName);
  if (!fs.existsSync(filePath)) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "Document file is missing.", {
      code: "DOCUMENT_FILE_MISSING",
    });
  }
  response.download(filePath, document.fileName);
};

export const handleDeleteRfqDocument = async (
  request: Request,
  response: Response,
) => {
  const removed = await removeRfqDocument(
    Number(request.params.id),
    Number(request.params.documentId),
    getAuthUser(request),
  );
  const filePath = path.join(
    rfqDocumentUploadRoot,
    removed.document.storedName,
  );
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // File may already be gone; the database row is removed.
  }
  response.json({
    deletedLineCount: removed.deletedLineCount,
  });
};

export const handleUploadRfqDocumentGroup = async (
  request: Request,
  response: Response,
) => {
  const files = request.files as Express.Multer.File[] | undefined;
  if (!files || files.length < 2) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Select at least 2 files for a document group.",
      { code: "GROUP_TOO_SMALL" },
    );
  }

  const created = await addRfqDocumentGroup(
    Number(request.params.id),
    files.map((file) => ({
      originalName: file.originalname,
      storedName: file.filename,
      mimeType: file.mimetype,
      path: file.path,
    })),
    getAuthUser(request),
  );
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleDeleteRfqDocumentGroup = async (
  request: Request,
  response: Response,
) => {
  const groupId = request.params.groupId;
  if (!groupId || Array.isArray(groupId)) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Invalid group ID.", {
      code: "INVALID_GROUP_ID",
    });
  }
  const result = await removeRfqDocumentGroup(
    Number(request.params.id),
    groupId,
    getAuthUser(request),
  );
  response.json(result);
};
