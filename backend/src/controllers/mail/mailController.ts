import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth.middleware.js";
import {
  completeMicrosoftConnect,
  disconnectMicrosoft,
  microsoftConnectFailedUrl,
  microsoftConnectUrl,
  microsoftStatus,
} from "../../services/mail/mailService.js";
import {
  completeRfqMailboxGoogle,
  disconnectRfqMailbox,
  listRfqMailboxEmails,
  rfqMailboxConnectUrl,
  rfqMailboxFailedUrl,
  rfqMailboxStatus,
} from "../../services/mail/rfqMailboxService.js";
import { checkRfqIntakeNow } from "../../services/mail/intakePoller.js";
import type { ListPagingQuery } from "../../db/_shared/paging.js";
import { HTTP_STATUS } from "../../utils/errors/index.js";

export const handleMicrosoftStatus = async (
  request: Request,
  response: Response,
) => {
  const user = getAuthUser(request);
  response.json(await microsoftStatus(user.sub));
};

export const handleMicrosoftConnect = (
  request: Request,
  response: Response,
) => {
  const user = getAuthUser(request);
  response.json({ url: microsoftConnectUrl(user.sub) });
};

export const handleMicrosoftCallback = async (
  request: Request,
  response: Response,
) => {
  const query = request.query as {
    code?: string;
    state?: string;
    error?: string;
  };
  if (query.error || !query.code || !query.state) {
    response.redirect(microsoftConnectFailedUrl(query.state));
    return;
  }
  try {
    const url = await completeMicrosoftConnect(query.code, query.state);
    response.redirect(url);
  } catch (error) {
    console.error("Microsoft OAuth callback failed.", error);
    response.redirect(microsoftConnectFailedUrl(query.state));
  }
};

export const handleMicrosoftDisconnect = async (
  request: Request,
  response: Response,
) => {
  const user = getAuthUser(request);
  await disconnectMicrosoft(user.sub);
  response.status(HTTP_STATUS.NO_CONTENT).send();
};

export const handleRfqMailboxStatus = async (
  _request: Request,
  response: Response,
) => {
  response.json(await rfqMailboxStatus());
};

export const handleRfqMailboxConnect = (
  request: Request,
  response: Response,
) => {
  const user = getAuthUser(request);
  response.json({
    url: rfqMailboxConnectUrl(String(request.params.provider), user.sub),
  });
};

export const handleGoogleCallback = async (
  request: Request,
  response: Response,
) => {
  const query = request.query as {
    code?: string;
    state?: string;
    error?: string;
  };
  if (query.error || !query.code || !query.state) {
    response.redirect(rfqMailboxFailedUrl());
    return;
  }
  try {
    response.redirect(await completeRfqMailboxGoogle(query.code, query.state));
  } catch (error) {
    console.error("Google OAuth callback failed.", error);
    response.redirect(rfqMailboxFailedUrl());
  }
};

export const handleRfqMailboxDisconnect = async (
  request: Request,
  response: Response,
) => {
  await disconnectRfqMailbox(getAuthUser(request).sub);
  response.status(HTTP_STATUS.NO_CONTENT).send();
};

export const handleRfqMailboxCheck = async (
  _request: Request,
  response: Response,
) => {
  response.json({ counts: await checkRfqIntakeNow() });
};

export const handleRfqMailboxEmails = async (
  request: Request,
  response: Response,
) => {
  response.json(
    await listRfqMailboxEmails(request.query as ListPagingQuery),
  );
};
