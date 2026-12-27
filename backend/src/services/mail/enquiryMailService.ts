import { findRfqById, listLineItems } from "../../db/rfq/rfqDb.js";
import { fieldsForRfq } from "../templates/templateService.js";
import {
  buildEnquiryContent,
  enquiryWorkbook,
  type EnquiryContent,
} from "./enquiryContent.js";
import { findSupplierById } from "../../db/suppliers/supplierDb.js";
import { listEnquiriesForRfq } from "../../db/rfq/supplierMatchDb.js";
import { markEnquirySentMail } from "../../db/mail/mailDb.js";
import type { SupplierEnquiry } from "../../types/rfq.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { withMicrosoftAccessToken } from "./mailService.js";
import { graphCreateAndSendMail } from "./microsoftGraph.js";

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const enquiryHtml = (
  internalId: string,
  supplierName: string,
  content: EnquiryContent,
) => {
  // With an Excel attachment the body keeps only the fixed columns.
  const columnCount = content.attachment
    ? content.fixedColumnCount
    : content.columns.length;
  const head = content.columns
    .slice(0, columnCount)
    .map((column) => `<th>${escapeHtml(column.label)}</th>`)
    .join("");
  const rows = content.rows
    .map(
      (row) =>
        `<tr>${row
          .slice(0, columnCount)
          .map((cell) => `<td>${escapeHtml(cell)}</td>`)
          .join("")}</tr>`,
    )
    .join("");
  return `
    <p>Hello ${escapeHtml(supplierName)},</p>
    <p>Please quote the following items for RFQ <strong>${escapeHtml(internalId)}</strong>.</p>
    <table border="1" cellpadding="6" cellspacing="0">
      <thead><tr>${head}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${
      content.attachment
        ? "<p>Full item details (specifications, OEM references, inspection requirements) are in the attached Excel sheet.</p>"
        : ""
    }
    <p>Reply to this email with your quotation.</p>
  `;
};

/** What each selected enquiry would send, for preview and for sending. */
export const enquiryContentsForRfq = async (
  rfqId: number,
  enquiryIds?: number[],
) => {
  const rfq = await findRfqById(rfqId);
  if (!rfq) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "RFQ not found.", {
      code: "RFQ_NOT_FOUND",
    });
  }
  const wanted = enquiryIds ? new Set(enquiryIds) : undefined;
  const [enquiries, lines, fields] = await Promise.all([
    listEnquiriesForRfq(rfqId),
    listLineItems(rfqId),
    fieldsForRfq(rfq),
  ]);
  return {
    rfq,
    contents: enquiries
      .filter((enquiry) => !wanted || wanted.has(enquiry.id))
      .map((enquiry) => ({
        enquiry,
        content: buildEnquiryContent(enquiry, lines, fields),
      })),
  };
};

export const sendEnquiryEmails = async (
  rfqId: number,
  userId: number,
  enquiryIds: number[],
): Promise<number> => {
  const wanted = new Set(enquiryIds);
  const { rfq, contents } = await enquiryContentsForRfq(rfqId, enquiryIds);
  if (!contents.length || contents.length !== wanted.size) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Choose an enquiry to send.", {
      code: "ENQUIRY_REQUIRED",
    });
  }

  const missing: string[] = [];
  const ready: {
    enquiry: SupplierEnquiry;
    content: EnquiryContent;
    email: string;
  }[] = [];
  for (const { enquiry, content } of contents) {
    const supplier = await findSupplierById(enquiry.supplierId);
    const email = (supplier?.email ?? "").trim();
    if (!email) missing.push(enquiry.supplierName);
    else ready.push({ enquiry, content, email });
  }
  if (missing.length) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      `Add an email on these suppliers first: ${missing.join(", ")}.`,
      { code: "SUPPLIER_EMAIL_REQUIRED" },
    );
  }

  return withMicrosoftAccessToken(userId, async (accessToken) => {
    for (const pack of ready) {
      const subject = `Supplier enquiry — ${rfq.internalId} — #E${pack.enquiry.id}`;
      const sent = await graphCreateAndSendMail(accessToken, {
        to: pack.email,
        subject,
        html: enquiryHtml(rfq.internalId, pack.enquiry.supplierName, pack.content),
        attachments: pack.content.attachment
          ? [
              {
                name: `${rfq.internalId}-E${pack.enquiry.id}.xlsx`,
                contentType:
                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                content: enquiryWorkbook(pack.content),
              },
            ]
          : [],
      });
      await markEnquirySentMail(pack.enquiry.id, {
        userId,
        toEmail: pack.email,
        graphMessageId: sent.graphMessageId,
        conversationId: sent.conversationId,
        internetMessageId: sent.internetMessageId,
        sentContent: pack.content,
      });
    }
    return ready.length;
  });
};
