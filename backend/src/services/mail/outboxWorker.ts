import { OUTBOX } from "../../config/businessRules.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import { withTransaction } from "../../db/_shared/index.js";
import { markEnquirySentMail } from "../../db/mail/mailDb.js";
import { claimNextAction, finishAction } from "../../db/mail/outboxDb.js";
import { listEnquiryVersions, setVersionStatus } from "../../db/rfq/enquiryVersionDb.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES, type AuditAction } from "../../types/audit.js";
import { OUTBOX_STATUSES, type OutboxAction } from "../../types/sourcing.js";
import { isAppError } from "../../utils/errors/index.js";
import { requireSendable, updateStage } from "../rfq/enquiryService.js";
import { lockRfq } from "../rfq/sourcingService.js";
import { enquiryEmail } from "./enquiryMailService.js";
import { withMicrosoftAccessToken } from "./mailService.js";
import { graphFindSentMail, graphSendMail, type SentMail } from "./microsoftGraph.js";

/**
 * Sends what is in the outbox. One email per enquiry version, whatever fails:
 * - an action is claimed in the database before anything is sent;
 * - every email carries the action's key, and any further try first looks in
 *   the mailbox for an email with that key;
 * - when that search is not possible, nothing is sent.
 */

const errorText = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 500);

/** The mail server answered and refused, so nothing went out. */
const wasRefused = (error: unknown) => isAppError(error) && error.statusCode < 500;

const audit = (
  action: OutboxAction,
  type: AuditAction,
  data: Record<string, unknown> = {},
) =>
  recordAudit({
    actorId: null,
    action: type,
    entityType: AUDIT_ENTITIES.ENQUIRY,
    entityId: action.enquiryId,
    rfqId: action.rfqId,
    data: {
      outboxId: action.id,
      versionId: action.enquiryVersionId,
      approvalTaskId: action.approvalTaskId,
      requestedBy: action.createdBy,
      attempts: action.attempts,
      ...data,
    },
  });

const markSent = (action: OutboxAction, sent: SentMail | null) =>
  withTransaction(async () => {
    await lockRfq(action.rfqId);
    const versions = (await listEnquiryVersions(action.rfqId)).filter(
      (row) => row.enquiryId === action.enquiryId,
    );
    const version = versions.find((row) => row.id === action.enquiryVersionId);
    await finishAction(action.id, {
      status: OUTBOX_STATUSES.SENT,
      externalId: sent?.graphMessageId ?? "",
      receipt: { ...sent, toEmail: version?.toEmail ?? "", recordedAt: new Date().toISOString() },
    });
    await audit(action, AUDIT_ACTIONS.ENQUIRY_SENT, { toEmail: version?.toEmail, ...sent });
    if (!version) return;
    for (const older of versions) {
      if (older.version < version.version && older.status === "SENT") {
        await setVersionStatus(older.id, "SUPERSEDED");
      }
    }
    await setVersionStatus(version.id, "SENT");
    await markEnquirySentMail(action.enquiryId, {
      userId: action.createdBy,
      toEmail: version.toEmail,
      graphMessageId: sent?.graphMessageId ?? "",
      conversationId: sent?.conversationId ?? "",
      internetMessageId: sent?.internetMessageId ?? "",
      sentContent: version.content,
    });
    await updateStage(action.rfqId, action.createdBy);
  });

const giveUpOrRetry = async (
  action: OutboxAction,
  status: "QUEUED" | "UNKNOWN",
  error: unknown,
) => {
  const last = action.attempts >= action.maxAttempts;
  const delays = OUTBOX.RETRY_DELAYS_MS;
  await finishAction(action.id, {
    // An unknown result is never called a failure; it gets one more look.
    status: last && status === "QUEUED" ? OUTBOX_STATUSES.FAILED : status,
    error: errorText(error),
    retryInMs: delays[Math.min(action.attempts, delays.length) - 1] ?? 0,
  });
  if (last) await audit(action, AUDIT_ACTIONS.ENQUIRY_SEND_FAILED, { error: errorText(error), status });
};

const processAction = async (action: OutboxAction) => {
  const find = () =>
    withMicrosoftAccessToken(action.createdBy, (token) =>
      graphFindSentMail(token, action.idempotencyKey),
    );

  if (action.attempts > 1) {
    let sent: SentMail | null;
    try {
      sent = await find();
    } catch (error) {
      await giveUpOrRetry(action, "UNKNOWN", error);
      return;
    }
    if (sent) {
      await markSent(action, sent);
      return;
    }
    if (action.attempts > action.maxAttempts) {
      const error = "The email is not in Sent Items, and no tries are left.";
      await finishAction(action.id, { status: OUTBOX_STATUSES.FAILED, error });
      await audit(action, AUDIT_ACTIONS.ENQUIRY_SEND_FAILED, { error });
      return;
    }
  }

  let ready;
  try {
    ready = await requireSendable(action.rfqId, action.enquiryId, action.enquiryVersionId);
    if (ready.approval.id !== action.approvalTaskId || ready.approval.payloadHash !== action.payloadHash) {
      throw new Error("The approval is not the one this email was queued with.");
    }
  } catch (error) {
    if (!isAppError(error) && !(error instanceof Error && error.message.startsWith("The approval"))) {
      // Our own database had a problem; the approval itself may be fine.
      await giveUpOrRetry(action, "QUEUED", error);
      return;
    }
    await finishAction(action.id, { status: OUTBOX_STATUSES.CANCELLED, error: errorText(error) });
    await audit(action, AUDIT_ACTIONS.ENQUIRY_SEND_CANCELLED, { reason: errorText(error) });
    return;
  }

  const { facts, enquiry, version } = ready;
  try {
    await withMicrosoftAccessToken(action.createdBy, (token) =>
      graphSendMail(token, {
        sendKey: action.idempotencyKey,
        to: version.toEmail,
        ...enquiryEmail(facts.rfq.internalId, enquiry.supplierName, version),
      }),
    );
  } catch (error) {
    await giveUpOrRetry(action, wasRefused(error) ? "QUEUED" : "UNKNOWN", error);
    return;
  }
  // Only for the message ids; the email is out whether or not this works.
  const sent = await find().catch(() => null);
  await markSent(action, sent);
};

/** Sends everything that is due; returns how many actions it handled. */
export const processOutbox = async (): Promise<number> => {
  let handled = 0;
  for (;;) {
    const action = await claimNextAction();
    if (!action) return handled;
    handled += 1;
    try {
      await processAction(action);
    } catch (error) {
      // Stays marked as sending, so its result is looked up before any retry.
      console.error(`Outbox action ${action.id} was interrupted.`, error);
    }
  }
};

let running = false;
let again = false;

/** Runs the worker now, or once more when it is already running. */
export const wakeOutbox = () => {
  if (running) {
    again = true;
    return;
  }
  running = true;
  void processOutbox()
    .catch((error) => console.error("The outbox worker failed.", error))
    .finally(() => {
      running = false;
      if (again) {
        again = false;
        wakeOutbox();
      }
    });
};

export const startOutboxWorker = () => {
  const timer = setInterval(wakeOutbox, OUTBOX.POLL_MS);
  timer.unref();
  wakeOutbox();
  return () => clearInterval(timer);
};
