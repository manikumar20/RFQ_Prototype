import { env } from "../../config/env.js";
import {
  findIntakeEmail,
  intakeResumeFrom,
  saveIntakeEmail,
} from "../../db/mail/intakeDb.js";
import { noteRfqActivity } from "../../db/rfq/activityDb.js";
import type { IntakeEmailStatus, IntakeMessage } from "../../types/mail.js";
import { RFQ_ACTIVITY_TYPES } from "../rfq/rfqConstants.js";
import { ensureEmailRfq } from "../rfq/rfqService.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import {
  currentIntakeSource,
  listIntakeMessages,
  type IntakeSource,
} from "./intakeMailbox.js";
import { readIntakeEmail } from "./intakeParser.js";
import { INTAKE_EMAIL_STATUSES } from "./mailConstants.js";

/**
 * Turns invitation emails in the common RFQ mailbox into NEW, unassigned RFQs
 * (source EMAIL). Only the RFQ is created: no documents, no extraction. An
 * email whose RFQ No. / DOC No. already exists leaves that RFQ untouched.
 */

const MAX_ATTEMPTS = 3;
// Re-read a little before the newest handled email; mail can land late.
const OVERLAP_MS = 10 * 60_000;
const HOUR_MS = 3600_000;
// Longest subject / failure note stored per email.
const TEXT_MAX_CHARS = 1000;

const pollStart = async (source: IntakeSource) => {
  const resumeFrom = await intakeResumeFrom(
    source.provider,
    source.mailbox,
    MAX_ATTEMPTS,
  );
  if (resumeFrom) {
    return new Date(Date.parse(resumeFrom) - OVERLAP_MS).toISOString();
  }
  return new Date(
    Date.now() - env.rfqIntakeLookbackHours * HOUR_MS,
  ).toISOString();
};

const processMessage = async (
  source: IntakeSource,
  message: IntakeMessage,
): Promise<IntakeEmailStatus | null> => {
  const seen = await findIntakeEmail(source.provider, message.id);
  if (
    seen &&
    (seen.status !== INTAKE_EMAIL_STATUSES.FAILED ||
      seen.attempts >= MAX_ATTEMPTS)
  ) {
    return null;
  }
  const record = (
    status: IntakeEmailStatus,
    rfqId: number | null,
    note: string,
  ) =>
    saveIntakeEmail({
      provider: source.provider,
      mailbox: source.mailbox,
      messageId: message.id,
      subject: message.subject.slice(0, TEXT_MAX_CHARS),
      fromEmail: message.fromEmail,
      receivedAt: message.receivedAt,
      status,
      rfqId,
      note,
    });

  try {
    const reading = await readIntakeEmail(message);
    if (!reading.header) {
      await record(INTAKE_EMAIL_STATUSES.SKIPPED, null, reading.note);
      return INTAKE_EMAIL_STATUSES.SKIPPED;
    }
    const result = await ensureEmailRfq({
      ...reading.header,
      emailSubject: message.subject,
      emailReceivedAt: message.receivedAt,
    });
    if (!result.created) {
      await record(
        INTAKE_EMAIL_STATUSES.EXISTING,
        result.rfq.id,
        "RFQ No. / DOC No. already exists.",
      );
      return INTAKE_EMAIL_STATUSES.EXISTING;
    }
    if (reading.usage) {
      await noteRfqActivity(
        result.rfq.id,
        RFQ_ACTIVITY_TYPES.EMAIL_FIELDS_EXTRACTED,
        message.subject,
        null,
        reading.usage,
      );
    }
    await record(INTAKE_EMAIL_STATUSES.CREATED, result.rfq.id, "");
    return INTAKE_EMAIL_STATUSES.CREATED;
  } catch (error) {
    console.error(`RFQ intake failed for message ${message.id}.`, error);
    await record(
      INTAKE_EMAIL_STATUSES.FAILED,
      null,
      (error as Error).message.slice(0, TEXT_MAX_CHARS),
    ).catch((saveError) =>
      console.error("Unable to record RFQ intake failure.", saveError),
    );
    return INTAKE_EMAIL_STATUSES.FAILED;
  }
};

export type IntakeCounts = Partial<Record<IntakeEmailStatus, number>>;

/** Outcome of the latest check, shown in the mailbox settings on Incoming RFQs. */
export const lastIntakeCheck: {
  at: string | null;
  error: string;
  errorCode: string;
  counts: IntakeCounts;
} = { at: null, error: "", errorCode: "", counts: {} };

const ingestRfqIntake = async (): Promise<IntakeCounts | null> => {
  const source = await currentIntakeSource();
  if (!source) return null;
  const messages = await listIntakeMessages(source, await pollStart(source));
  const counts: IntakeCounts = {};
  for (const message of messages) {
    // Our own sent copies and auto-replies from the mailbox itself.
    if (message.fromEmail === source.mailbox) continue;
    const status = await processMessage(source, message);
    if (status) counts[status] = (counts[status] ?? 0) + 1;
  }
  if (Object.keys(counts).length) {
    console.info("RFQ intake:", counts);
  }
  return counts;
};

// A slow check (many emails, Claude calls) must not overlap the next one.
let running = false;

const runCheck = async () => {
  running = true;
  try {
    const counts = await ingestRfqIntake();
    if (counts) {
      Object.assign(lastIntakeCheck, {
        at: new Date().toISOString(),
        error: "",
        errorCode: "",
        counts,
      });
    }
    return counts;
  } catch (error) {
    Object.assign(lastIntakeCheck, {
      at: new Date().toISOString(),
      error: (error as Error).message,
      errorCode: (error as { code?: string }).code ?? "",
      counts: {},
    });
    throw error;
  } finally {
    running = false;
  }
};

/** "Check now" from the mailbox settings on Incoming RFQs. */
export const checkRfqIntakeNow = async () => {
  if (running) {
    throw AppError(
      HTTP_STATUS.CONFLICT,
      "The mailbox is being checked already. Try again shortly.",
      { code: "RFQ_MAILBOX_BUSY" },
    );
  }
  const counts = await runCheck();
  if (!counts) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Connect the RFQ mailbox first.", {
      code: "RFQ_MAILBOX_NOT_CONNECTED",
    });
  }
  return counts;
};

export const startRfqIntakePoller = () => {
  console.info(
    `RFQ intake polls every ${Math.round(env.rfqIntakePollMs / 1000)}s once a mailbox is connected on Incoming RFQs.`,
  );
  const tick = () => {
    if (running) return;
    void runCheck().catch((error) => {
      console.error("RFQ intake poller failed.", error);
    });
  };
  const timer = setInterval(tick, env.rfqIntakePollMs);
  timer.unref();
  tick();
  return () => clearInterval(timer);
};
