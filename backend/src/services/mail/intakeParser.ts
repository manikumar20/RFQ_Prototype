import type Anthropic from "@anthropic-ai/sdk";
import { createClaudeClient } from "../external/claudeClient.js";
import { z } from "zod";
import { env } from "../../config/env.js";
import type { IntakeMessage } from "../../types/mail.js";
import type { EmailRfqInput } from "../../types/rfq.js";
import {
  CLAUDE_MAX_RETRIES,
  CLAUDE_TIMEOUT_MS,
  withClaudeSlot,
} from "../rfq/claudeLimiter.js";
import type { ExtractionTokenUsage } from "../rfq/extractionTokens.js";

/**
 * Reads an email from the common RFQ mailbox into the manual RFQ form fields.
 * Invitation subjects ("<Customer> has invited you to participate in an
 * event: PR10201439-RFQ6000151121-<title>") are read by pattern; Claude reads
 * the subject and body for the rest, and for numbers in other formats.
 */

export type IntakeHeader = Omit<
  EmailRfqInput,
  "emailSubject" | "emailReceivedAt"
>;

export type IntakeReading =
  | { header: IntakeHeader; usage: ExtractionTokenUsage | null }
  | { header: null; note: string; usage: ExtractionTokenUsage | null };

const TOOL_NAME = "save_rfq_email";
const MAX_OUTPUT_TOKENS = 1_000;
const FIELD_MAX_CHARS = 500;
const NUMBER_MAX_CHARS = 100;
const ADDRESS_MAX_CHARS = 2000;

// Prefixes are kept as written: RFQ6000151121, PR10201439. Our own internal
// ids ("RFQ-1001") have a hyphen and never match.
const RFQ_NUMBER = /\bRFQ\d{5,}\b/i;
const DOC_NUMBER = /\bPR\d{5,}\b/i;
const INVITATION =
  /^(?:\s*(?:re|fw|fwd)\s*:\s*)*(.+?)\s+has\s+(?:invited you to participate in|updated|changed|extended|amended)\s+(?:an?\s+|the\s+)?event\b/i;
const CANCELLED = /\b(?:cancel+ed|withdrawn)\b/i;
const RFQ_HINT =
  /\b(?:rfq|rfp|rfi|quotation|enquiry|inquiry|tender|bid|sourcing|event)\b/i;

const emptyHeader = (): IntakeHeader => ({
  customerRfqNumber: "",
  docNumber: "",
  customer: "",
  companyName: "",
  deliveryAddress: "",
  closingDate: "",
  closingTime: "",
  deliveryDate: "",
  buyerEmail: "",
  deliveryLocation: "",
});

type SubjectFields = Pick<
  IntakeHeader,
  "customerRfqNumber" | "docNumber" | "customer"
>;

export const parseIntakeSubject = (subject: string): SubjectFields => ({
  customerRfqNumber: RFQ_NUMBER.exec(subject)?.[0].toUpperCase() ?? "",
  docNumber: DOC_NUMBER.exec(subject)?.[0].toUpperCase() ?? "",
  customer: INVITATION.exec(subject)?.[1].trim() ?? "",
});

const FIELDS: Record<keyof IntakeHeader | "is_rfq", string> = {
  is_rfq:
    '"yes" if this email is a customer\'s request for quotation or an invitation / update to a sourcing event, else "no".',
  customerRfqNumber:
    "Customer's RFQ number, exactly as written (keep prefixes such as RFQ).",
  docNumber:
    "Customer's document / purchase requisition number, exactly as written (keep prefixes such as PR).",
  customer: "Customer organisation that sent the RFQ.",
  companyName:
    "Customer company or entity named for this RFQ, if different wording is given.",
  buyerEmail:
    "Email address of the customer's buyer / contact person, not a no-reply address.",
  closingDate: "Closing / due / submission deadline date as YYYY-MM-DD.",
  closingTime: "Closing time as 24-hour HH:MM.",
  deliveryDate: "Required delivery date as YYYY-MM-DD.",
  deliveryLocation: "Delivery location / site / Incoterm place.",
  deliveryAddress: "Full delivery address.",
};

const extractWithClaude = async (
  message: IntakeMessage,
): Promise<{ raw: Record<string, unknown>; usage: ExtractionTokenUsage }> => {
  const model = env.headerExtractionModel;
  const tool: Anthropic.Tool = {
    name: TOOL_NAME,
    description: "Save the RFQ fields read from the email.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(
        Object.entries(FIELDS).map(([key, description]) => [
          key,
          key === "is_rfq"
            ? { type: "string", enum: ["yes", "no"], description }
            : { type: "string", description },
        ]),
      ),
      required: Object.keys(FIELDS),
    },
  };
  const client = createClaudeClient({ timeout: CLAUDE_TIMEOUT_MS,
    maxRetries: CLAUDE_MAX_RETRIES,
  });
  const response = await withClaudeSlot(() =>
    client.messages.create({
      model,
      max_tokens: MAX_OUTPUT_TOKENS,
      output_config: { effort: "low" },
      tools: [tool],
      tool_choice: { type: "auto" },
      messages: [
        {
          role: "user",
          content: [
            "This email arrived in our common RFQ mailbox. We are the supplier being invited; we are never the customer.",
            `Read it and call ${TOOL_NAME} once. Use an empty string for any field the email does not show. Never guess.`,
            `From: ${message.fromEmail}`,
            `Subject: ${message.subject}`,
            `Body:\n${message.bodyText}`,
          ].join("\n\n"),
        },
      ],
    }),
  );
  const call = response.content.find(
    (block) => block.type === "tool_use" && block.name === TOOL_NAME,
  );
  return {
    raw:
      call && call.type === "tool_use"
        ? ((call.input ?? {}) as Record<string, unknown>)
        : {},
    usage: {
      inputTokens: response.usage.input_tokens ?? 0,
      outputTokens: response.usage.output_tokens ?? 0,
      model,
    },
  };
};

const text = (value: unknown, max = FIELD_MAX_CHARS) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const validDate = (value: unknown) => {
  const date = text(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date))
    ? date
    : "";
};

const cleanHeader = (raw: Record<string, unknown>): IntakeHeader => {
  const time = text(raw.closingTime);
  const email = text(raw.buyerEmail);
  const closingDate = validDate(raw.closingDate);
  return {
    customerRfqNumber: text(raw.customerRfqNumber, NUMBER_MAX_CHARS),
    docNumber: text(raw.docNumber, NUMBER_MAX_CHARS),
    customer: text(raw.customer),
    companyName: text(raw.companyName),
    deliveryAddress: text(raw.deliveryAddress, ADDRESS_MAX_CHARS),
    closingDate,
    closingTime:
      closingDate && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : "",
    deliveryDate: validDate(raw.deliveryDate),
    buyerEmail: z.string().email().safeParse(email).success ? email : "",
    deliveryLocation: text(raw.deliveryLocation),
  };
};

/** Subject pattern wins for numbers and customer; Claude fills the gaps. */
const mergeHeaders = (
  fromSubject: SubjectFields,
  fromBody: IntakeHeader,
): IntakeHeader => {
  const merged = { ...fromBody };
  (Object.keys(fromSubject) as (keyof SubjectFields)[]).forEach((key) => {
    if (fromSubject[key]) merged[key] = fromSubject[key];
  });
  return merged;
};

export const readIntakeEmail = async (
  message: IntakeMessage,
): Promise<IntakeReading> => {
  const fromSubject = parseIntakeSubject(message.subject);
  const subjectHasNumber = Boolean(
    fromSubject.customerRfqNumber || fromSubject.docNumber,
  );

  if (CANCELLED.test(message.subject)) {
    return { header: null, note: "Cancellation notice.", usage: null };
  }
  if (
    !subjectHasNumber &&
    !fromSubject.customer &&
    !RFQ_HINT.test(`${message.subject}\n${message.bodyText}`)
  ) {
    return { header: null, note: "Not an RFQ email.", usage: null };
  }

  let fromBody = emptyHeader();
  let isRfq = subjectHasNumber;
  let usage: ExtractionTokenUsage | null = null;
  if (env.anthropicApiKey) {
    try {
      const extracted = await extractWithClaude(message);
      usage = extracted.usage;
      fromBody = cleanHeader(extracted.raw);
      isRfq = subjectHasNumber || text(extracted.raw.is_rfq) === "yes";
    } catch (error) {
      // Without the subject numbers there is nothing to go on: retry later.
      if (!subjectHasNumber) throw error;
      console.error("RFQ email field extraction failed.", error);
    }
  }

  const header = mergeHeaders(fromSubject, fromBody);
  if (!header.customerRfqNumber && !header.docNumber) {
    return { header: null, note: "No RFQ No. or DOC No. found.", usage };
  }
  if (!isRfq) {
    return { header: null, note: "Not an RFQ email.", usage };
  }
  return { header, usage };
};
