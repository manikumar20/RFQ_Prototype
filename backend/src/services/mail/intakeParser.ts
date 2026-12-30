import type Anthropic from "@anthropic-ai/sdk";

import { z } from "zod";
import { env } from "../../config/env.js";
import type { IntakeMessage } from "../../types/mail.js";
import type { EmailRfqInput } from "../../types/rfq.js";
import {
  EVIDENCE_ORIGINS,
  SOURCE_CHECKS,
  type FieldSource,
} from "../../types/evidence.js";
import { callModel } from "../ai/callModel.js";
import { taggedText, type DocumentLine } from "../rfq/documentLines.js";
import type { ExtractionTokenUsage } from "../rfq/extractionTokens.js";
import {
  parseSources,
  resolveSource,
  SOURCES_PROMPT,
  sourcesSchema,
} from "../rfq/fieldEvidence.js";
import { MAIL_BODY_MAX_CHARS } from "./mailConstants.js";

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

type AiReading = { usage: ExtractionTokenUsage | null; callId: number | null };

export type IntakeReading = AiReading &
  (
    | {
        header: IntakeHeader;
        /** Where each filled field was read; keys are IntakeHeader names. */
        sources: FieldSource[];
      }
    | { header: null; note: string }
  );

const NOT_READ: AiReading = { usage: null, callId: null };

const TOOL_NAME = "save_rfq_email";
const PROMPT_VERSION = "2026-12-29.1";
const MAX_OUTPUT_TOKENS = 4_000;
const FIELD_MAX_CHARS = 500;
const NUMBER_MAX_CHARS = 100;
const ADDRESS_MAX_CHARS = 2000;

// Prefixes are kept as written: RFQ6000151121, PR10201439. Our own internal
// ids ("RFQ-1001") have a hyphen and never match.
const RFQ_NUMBER = /\bRFQ\d{5,}\b/i;
/** "RFQ No: 77812", "RFQ #A17". */
const RFQ_NUMBER_LABELLED =
  /\bRFQ(?:\s*(?:No|Number|Ref|Reference)\b\.?\s*[:#]?|\s*[:#])\s*(?!RFQ-)([A-Z0-9][A-Z0-9/_-]*\d[A-Z0-9/_-]*|\d)/i;
/** "RFQ TEST-001", "RFQ 2027/044"; not "RFQ 2in valves" or "RFQ due 8 January". */
const RFQ_NUMBER_AFTER =
  /\bRFQ\s+(?!RFQ-)([A-Z]{2,}[-/_][A-Z0-9/_-]*\d[A-Z0-9/_-]*|\d{4}[-/_]\d[A-Z0-9/_-]*|\d{5,})\b/i;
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

const rfqNumberIn = (subject: string) =>
  RFQ_NUMBER.exec(subject)?.[0] ??
  RFQ_NUMBER_LABELLED.exec(subject)?.[1] ??
  RFQ_NUMBER_AFTER.exec(subject)?.[1] ??
  "";

/** Why an RFQ email was skipped; "Check now" reads these again. */
export const NO_NUMBER_NOTE = "No RFQ No. or DOC No. found.";

type SubjectFields = Pick<
  IntakeHeader,
  "customerRfqNumber" | "docNumber" | "customer"
>;

export const parseIntakeSubject = (subject: string): SubjectFields => ({
  customerRfqNumber: rfqNumberIn(subject).toUpperCase(),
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

/** The subject is the first line, so L1 always means the subject. */
const emailLines = (message: IntakeMessage): DocumentLine[] => [
  { text: message.subject, page: null, location: "Email subject" },
  ...message.bodyText
    .slice(0, MAIL_BODY_MAX_CHARS)
    .split("\n")
    .map((line) => ({ text: line, page: null, location: "Email body" })),
];

const emailSchema = z
  .object({ is_rfq: z.enum(["yes", "no"]), sources: z.array(z.string()) })
  .catchall(z.string());

const extractWithClaude = async (
  message: IntakeMessage,
  lines: DocumentLine[],
) => {
  const fieldKeys = Object.keys(FIELDS).filter((key) => key !== "is_rfq");
  const tool: Anthropic.Tool = {
    name: TOOL_NAME,
    description: "Save the RFQ fields read from the email.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        ...Object.fromEntries(
          Object.entries(FIELDS).map(([key, description]) => [
            key,
            key === "is_rfq"
              ? { type: "string", enum: ["yes", "no"], description }
              : { type: "string", description },
          ]),
        ),
        sources: sourcesSchema(fieldKeys),
      },
      required: [...Object.keys(FIELDS), "sources"],
    },
  };
  return callModel({
    purpose: "rfq_email",
    promptVersion: PROMPT_VERSION,
    model: env.headerExtractionModel,
    maxTokens: MAX_OUTPUT_TOKENS,
    effort: "low",
    output: { tool, schema: emailSchema },
    rfqId: null,
    content: [
      "This email arrived in our common RFQ mailbox. We are the supplier being invited; we are never the customer.",
      `Read it and call ${TOOL_NAME} once. Use an empty string for any field the email does not show. Never guess.`,
      SOURCES_PROMPT,
      `From: ${message.fromEmail}`,
      `Subject: ${message.subject}`,
      `The email, one tagged line each (L1 is the subject):\n${taggedText(lines)}`,
    ].join("\n\n"),
  });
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

/** Subject numbers were matched by pattern; the rest was read by the model. */
const headerSources = (
  header: IntakeHeader,
  fromSubject: SubjectFields,
  cited: string[],
  lines: DocumentLine[],
): FieldSource[] => {
  const refs = new Map(parseSources(cited).map((source) => [source.key, source]));
  return Object.entries(header).flatMap(([key, value]) => {
    if (!value) return [];
    if (key in fromSubject && fromSubject[key as keyof SubjectFields]) {
      return [
        {
          key,
          origin: EVIDENCE_ORIGINS.RULE,
          page: null,
          location: "Email subject",
          span: lines[0]?.text ?? null,
          sourceCheck: SOURCE_CHECKS.FOUND,
          confidence: 1,
        },
      ];
    }
    return [resolveSource(refs.get(key), key, value, lines)];
  });
};

export const readIntakeEmail = async (
  message: IntakeMessage,
): Promise<IntakeReading> => {
  const fromSubject = parseIntakeSubject(message.subject);
  const subjectHasNumber = Boolean(
    fromSubject.customerRfqNumber || fromSubject.docNumber,
  );

  if (CANCELLED.test(message.subject)) {
    return { header: null, note: "Cancellation notice.", ...NOT_READ };
  }
  if (
    !subjectHasNumber &&
    !fromSubject.customer &&
    !RFQ_HINT.test(`${message.subject}\n${message.bodyText}`)
  ) {
    return { header: null, note: "Not an RFQ email.", ...NOT_READ };
  }

  let fromBody = emptyHeader();
  let isRfq = subjectHasNumber;
  let read = NOT_READ;
  let cited: string[] = [];
  const lines = emailLines(message);
  if (env.anthropicApiKey) {
    try {
      const { data, usage, callId } = await extractWithClaude(message, lines);
      read = { usage, callId };
      fromBody = cleanHeader(data ?? {});
      cited = data?.sources ?? [];
      isRfq = subjectHasNumber || data?.is_rfq === "yes";
    } catch (error) {
      // Without the subject numbers there is nothing to go on: retry later.
      if (!subjectHasNumber) throw error;
      console.error("RFQ email field extraction failed.", error);
    }
  }

  const header = mergeHeaders(fromSubject, fromBody);
  if (!header.customerRfqNumber && !header.docNumber) {
    return { header: null, note: NO_NUMBER_NOTE, ...read };
  }
  if (!isRfq) {
    return { header: null, note: "Not an RFQ email.", ...read };
  }
  return {
    header,
    sources: headerSources(header, fromSubject, cited, lines),
    ...read,
  };
};
