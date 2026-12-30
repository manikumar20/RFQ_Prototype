import { z } from "zod";
import { MAX_PAGE_SIZE } from "../../db/_shared/paging.js";
import {
  LINE_ITEM_INACTIVE_REASONS,
  RFQ_STATUSES,
} from "../../services/rfq/rfqConstants.js";

const EMAIL_BODY_MAX_CHARS = 200_000;
const MAX_LINES_PER_SELECTION = 1000;
const FIELD_KEY_MAX_CHARS = 100;
const MAX_FIELDS_PER_REVIEW = 1000;
const NOTE_MAX_CHARS = 1000;

const optionalDate = z
  .string()
  .refine(
    (value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value),
    "Please enter a valid date.",
  );

const todayIso = () => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
};

export const rfqFormSchema = z
  .object({
    customerRfqNumber: z.string().trim().default(""),
    customer: z.string().default(""),
    companyName: z.string().default(""),
    deliveryAddress: z.string().default(""),
    receivedDate: optionalDate.default(""),
    closingDate: optionalDate.default(""),
    closingTime: z
      .string()
      .trim()
      .refine(
        (value) => value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value),
        "Please enter a valid closing time.",
      )
      .default(""),
    deliveryDate: optionalDate.default(""),
    docNumber: z.string().trim().default(""),
    buyerEmail: z
      .string()
      .trim()
      .refine(
        (value) => value === "" || z.string().email().safeParse(value).success,
        "Please enter a valid buyer email.",
      )
      .default(""),
    deliveryLocation: z.string().default(""),
  })
  .refine(
    (value) => value.customerRfqNumber.length > 0 || value.docNumber.length > 0,
    "RFQ No. or DOC No. is required.",
  )
  .refine(
    (value) => value.receivedDate === "" || value.receivedDate <= todayIso(),
    "Received date cannot be in the future.",
  );

export const rfqLineItemSchema = z.object({
  customerItemNumber: z.string().default(""),
  description: z.string().trim().min(1, "Description is required."),
  productName: z.string().default(""),
  manufacturers: z
    .array(
      z.object({
        name: z.string().default(""),
        partNumber: z.string().default(""),
      }),
    )
    .default([]),
  manufacturer: z.string().default(""),
  partNumber: z.string().default(""),
  quantity: z.string().trim().min(1, "Quantity is required."),
  unitOfMeasure: z.string().default(""),
  currency: z.string().default(""),
  technicalSpecification: z.string().default(""),
  // Optional template field values; cleaned against the RFQ's template.
  extraFields: z
    .record(
      z.string(),
      z.union([
        z.string(),
        z.array(z.string()),
        z.array(z.object({ name: z.string(), value: z.string() })),
      ]),
    )
    .optional(),
});

export const assignRfqSchema = z.object({
  assignedUserId: z.number().int().positive("Select a user.").nullable(),
});

export const assignRfqsSchema = z.object({
  rfqIds: z
    .array(z.number().int().positive())
    .min(1, "Select at least one RFQ."),
  assignedUserId: z.number().int().positive("Select a user."),
});

export const emailBodySchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Paste the email body.")
    .max(EMAIL_BODY_MAX_CHARS, "Email body is too long."),
});

export const rfqIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const rfqSnapshotParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  snapshotId: z.coerce.number().int().positive(),
});

/** A header field (lineItemId null) or a field on one line. */
const fieldRef = {
  lineItemId: z.number().int().positive().nullable(),
  key: z.string().trim().min(1).max(FIELD_KEY_MAX_CHARS),
};

export const verifyFieldsSchema = z.object({
  fields: z
    .array(z.object({ ...fieldRef, value: z.string() }))
    .min(1, "Choose a field to verify.")
    .max(MAX_FIELDS_PER_REVIEW),
});

export const correctFieldSchema = z.object({
  ...fieldRef,
  value: z.unknown(),
});

export const clarificationSchema = z.object({
  ...fieldRef,
  note: z
    .string()
    .trim()
    .min(1, "Say what has to be clarified.")
    .max(NOTE_MAX_CHARS),
});

export const rfqDocumentGroupParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  groupId: z.string().uuid("Invalid group ID."),
});

export const rfqLineItemParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  lineItemId: z.coerce.number().int().positive(),
});

export const confirmProductMatchSchema = z.object({
  optionIndex: z.number().int().min(0).default(0),
});

export const rfqOutcomeSchema = z.object({
  status: z.enum([RFQ_STATUSES.COMPLETED, RFQ_STATUSES.CLOSED]),
});

export const supplierIdBodySchema = z.object({
  supplierId: z.number().int().positive("Select a supplier."),
});

/** Tick or untick one supplier on many lines at once (Enquiries tab). */
export const supplierSelectionBodySchema = z.object({
  supplierId: z.number().int().positive("Select a supplier."),
  lineItemIds: z
    .array(z.number().int().positive())
    .min(1)
    .max(MAX_LINES_PER_SELECTION),
  selected: z.boolean(),
});

export const lineItemActiveSchema = z.object({
  isActive: z.boolean(),
  reason: z
    .enum([
      LINE_ITEM_INACTIVE_REASONS.DUPLICATE,
      LINE_ITEM_INACTIVE_REASONS.NO_BID,
      LINE_ITEM_INACTIVE_REASONS.CUSTOMER_SUPPLIED,
      LINE_ITEM_INACTIVE_REASONS.MANUAL,
    ])
    .optional(),
});

export const listRfqsQuerySchema = z.object({
  view: z
    .enum(["unassigned", "assigned", "history"], {
      required_error: "view is required.",
    })
    .optional(),
  status: z
    .enum([
      RFQ_STATUSES.NEW,
      RFQ_STATUSES.UNASSIGNED,
      RFQ_STATUSES.ASSIGNED,
      RFQ_STATUSES.EXTRACTION,
      RFQ_STATUSES.REVIEW,
      RFQ_STATUSES.SUPPLIER_IDENTIFICATION,
      RFQ_STATUSES.SUPPLIER_ENQUIRY,
      RFQ_STATUSES.WAITING_FOR_QUOTES,
      RFQ_STATUSES.SUPPLIER_SELECTION,
      RFQ_STATUSES.COMMERCIAL,
      RFQ_STATUSES.QUOTE_READY,
      RFQ_STATUSES.QUOTE_SUBMITTED,
      RFQ_STATUSES.COMPLETED,
      RFQ_STATUSES.CLOSED,
    ])
    .optional()
    .or(z.literal("")),
  assignedUserId: z.string().optional(),
  q: z.string().optional(),
  dateFrom: optionalDate.optional().or(z.literal("")),
  dateTo: optionalDate.optional().or(z.literal("")),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
  sort: z.enum(["created", "activity"]).optional(),
});

const reason = z.string().trim().min(1, "Give a reason.").max(NOTE_MAX_CHARS);
const rowId = z.number().int().positive();
const TERM_MAX_CHARS = 500;

export const supplierExceptionSchema = z.object({
  lineItemId: rowId,
  supplierId: rowId,
  reason,
});

export const fieldExceptionSchema = z.object({
  lineItemId: rowId,
  key: z.string().min(1).max(FIELD_KEY_MAX_CHARS),
  reason,
});

const enquiryIds = z.array(rowId).min(1, "Choose an enquiry.").max(200);

export const enquiryIdsSchema = z.object({ enquiryIds });

export const enquiryTermsSchema = z.object({
  enquiryIds,
  deadline: z
    .string()
    .datetime({ offset: true, message: "Enter a valid deadline." })
    .transform((value) => new Date(value).toISOString())
    .nullable(),
  terms: z.object({
    deliveryTerms: z.string().trim().max(TERM_MAX_CHARS).default(""),
    paymentTerms: z.string().trim().max(TERM_MAX_CHARS).default(""),
    quoteValidityDays: z.number().int().min(1).max(3650).nullable().default(null),
    notes: z.string().trim().max(NOTE_MAX_CHARS).default(""),
  }),
});
