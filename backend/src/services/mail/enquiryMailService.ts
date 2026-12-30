import { ENQUIRY_TIME_ZONE } from "../../config/businessRules.js";
import type { EnquiryTerms, EnquiryVersion } from "../../types/sourcing.js";
import { enquiryWorkbook } from "./enquiryContent.js";
import type { MailAttachment } from "./microsoftGraph.js";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const deadlineText = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: ENQUIRY_TIME_ZONE,
    timeZoneName: "short",
  }).format(new Date(iso));

const termLines = (deadline: string | null, terms: EnquiryTerms): [string, string][] =>
  (
    [
      ["Quote needed by", deadline ? deadlineText(deadline) : ""],
      ["Delivery terms", terms.deliveryTerms],
      ["Payment terms", terms.paymentTerms],
      ["Quote must stay valid for", terms.quoteValidityDays ? `${terms.quoteValidityDays} days` : ""],
      ["Notes", terms.notes],
    ] as [string, string][]
  ).filter(([, value]) => value);

export const enquiryAttachmentName = (internalId: string, enquiryId: number) =>
  `${internalId}-E${enquiryId}.xlsx`;

/** The email for one version. The same version always gives the same email. */
export const enquiryEmail = (
  internalId: string,
  supplierName: string,
  version: Pick<
    EnquiryVersion,
    "enquiryId" | "content" | "deadline" | "terms" | "attachments"
  > & { version: number },
): { subject: string; html: string; attachments: MailAttachment[] } => {
  const { content } = version;
  // With an Excel attachment the body keeps only the fixed columns.
  const columnCount = content.attachment ? content.fixedColumnCount : content.columns.length;
  const cells = (tag: string, values: string[]) =>
    `<tr>${values
      .slice(0, columnCount)
      .map((value) => `<${tag}>${escapeHtml(value)}</${tag}>`)
      .join("")}</tr>`;
  const terms = termLines(version.deadline, version.terms)
    .map(([label, value]) => `<li>${escapeHtml(label)}: <strong>${escapeHtml(value)}</strong></li>`)
    .join("");
  return {
    // Replies are matched by the #E number, so it must stay in the subject.
    subject: `Supplier enquiry — ${internalId} — #E${version.enquiryId}${version.version > 1 ? ` (revision ${version.version})` : ""}`,
    html: `
    <p>Hello ${escapeHtml(supplierName)},</p>
    <p>Please quote the following items for RFQ <strong>${escapeHtml(internalId)}</strong>.</p>
    ${version.version > 1 ? "<p>This replaces our earlier enquiry with the same number.</p>" : ""}
    <table border="1" cellpadding="6" cellspacing="0">
      <thead>${cells("th", content.columns.map((column) => column.label))}</thead>
      <tbody>${content.rows.map((row) => cells("td", row)).join("")}</tbody>
    </table>
    ${terms ? `<ul>${terms}</ul>` : ""}
    ${
      content.attachment
        ? "<p>Full item details (specifications, OEM references, inspection requirements) are in the attached Excel sheet.</p>"
        : ""
    }
    <p>Reply to this email with your quotation.</p>
  `,
    attachments: version.attachments.map(({ name }) => ({
      name,
      contentType: XLSX_TYPE,
      content: enquiryWorkbook(content),
    })),
  };
};
