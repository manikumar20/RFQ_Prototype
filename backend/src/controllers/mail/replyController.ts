import fs from "node:fs";
import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth.middleware.js";
import {
  dismissTriage,
  getReplyFile,
  linkTriage,
  listTriage,
} from "../../services/mail/replyService.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";

export const handleListTriage = async (request: Request, response: Response) => {
  response.json({ items: await listTriage(getAuthUser(request)) });
};

export const handleLinkReply = async (request: Request, response: Response) => {
  const { enquiryId } = request.body as { enquiryId: number };
  await linkTriage(Number(request.params.id), enquiryId, getAuthUser(request));
  response.status(HTTP_STATUS.NO_CONTENT).send();
};

export const handleDismissReply = async (request: Request, response: Response) => {
  const { reason } = request.body as { reason: string };
  await dismissTriage(Number(request.params.id), reason, getAuthUser(request));
  response.status(HTTP_STATUS.NO_CONTENT).send();
};

export const handleDownloadReplyFile = async (request: Request, response: Response) => {
  const file = await getReplyFile(Number(request.params.id), getAuthUser(request));
  if (!fs.existsSync(file.path)) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "The file is missing.", { code: "FILE_NOT_FOUND" });
  }
  response.download(file.path, file.fileName);
};
