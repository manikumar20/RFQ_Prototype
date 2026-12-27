import { createRequire } from "node:module";
import type { RfqLineItem, SupplierEnquiry } from "../../types/rfq.js";
import {
  ITEM_SCOPE,
  type ExtraFieldValue,
  type TemplateField,
} from "../../types/templates.js";

/**
 * What a supplier sees for each enquiry line, driven by the RFQ's template:
 * only fields marked "show to supplier", never customer-identifying ones,
 * and parent-equipment details only on spare-part (PART / PARTIAL) lines.
 */

const require = createRequire(import.meta.url);
const XLSX = require("xlsx") as {
  utils: {
    aoa_to_sheet: (rows: string[][]) => unknown;
    book_new: () => unknown;
    book_append_sheet: (book: unknown, sheet: unknown, name: string) => void;
  };
  write: (book: unknown, options: { type: "buffer"; bookType: "xlsx" }) => Buffer;
};

export type EnquiryContent = {
  columns: { key: string; label: string }[];
  rows: string[][];
  /** Leading columns (item, product, qty, unit, maker) kept in the email body. */
  fixedColumnCount: number;
  /** True when the full table goes as an Excel attachment. */
  attachment: boolean;
};

/** Parent-unit details only make sense for spares. */
const PARENT_FIELDS = new Set([
  "oem_model_number",
  "oem_serial_number",
  "equipment_name",
  "equipment_manufacturer",
  "drawing_number",
  "position_number",
  "tag_number",
  "spir_number",
]);

/** Default fields the email already shows in fixed columns (or never sends). */
const FIXED_FIELDS = new Set([
  "line_no",
  "short_description",
  "product_name",
  "quantity",
  "uom",
  "currency",
  "manufacturers",
]);

/** Above this many extra columns the full table is attached as Excel. */
const MAX_INLINE_EXTRA_COLUMNS = 3;

const valueText = (value: ExtraFieldValue | undefined) => {
  if (!value) return "";
  if (typeof value === "string") return value;
  return value
    .map((entry) =>
      typeof entry === "string" ? entry : `${entry.name}: ${entry.value}`,
    )
    .join("; ");
};

const makerText = (line: RfqLineItem) =>
  line.manufacturers
    .map((option) =>
      [option.name, option.partNumber].filter(Boolean).join(" / "),
    )
    .filter(Boolean)
    .join("; ") ||
  [line.manufacturer, line.partNumber].filter(Boolean).join(" / ");

export const buildEnquiryContent = (
  enquiry: SupplierEnquiry,
  lines: RfqLineItem[],
  fields: TemplateField[],
): EnquiryContent => {
  const byId = new Map(lines.map((line) => [line.id, line]));
  const shown = fields.filter(
    (field) => field.showToSupplier && field.supplierShareable,
  );
  const showMaker = shown.some((field) => field.key === "manufacturers");
  const extraFields = shown.filter((field) => !FIXED_FIELDS.has(field.key));

  const cellFor = (field: TemplateField, line: RfqLineItem | undefined) => {
    if (!line) return "";
    if (field.key === "technical_specification") return line.technicalSpecification;
    const scope = valueText(line.extraFields.item_scope);
    if (
      PARENT_FIELDS.has(field.key) &&
      scope !== ITEM_SCOPE.PART &&
      scope !== ITEM_SCOPE.PARTIAL
    ) {
      return "";
    }
    return valueText(line.extraFields[field.key]);
  };

  const fixedColumns = [
    { key: "line_no", label: "Item" },
    { key: "product_name", label: "Product" },
    { key: "quantity", label: "Qty" },
    { key: "uom", label: "Unit" },
    ...(showMaker ? [{ key: "manufacturers", label: "Manufacturer / Part No." }] : []),
  ];
  const fixedRows = enquiry.items.map((item) => {
    const line = byId.get(item.lineItemId);
    return [
      item.customerItemNumber,
      item.productName || line?.description || "",
      item.quantity,
      item.unitOfMeasure,
      ...(showMaker ? [line ? makerText(line) : ""] : []),
    ];
  });

  // Keep only extra columns that have a value on at least one line.
  const extraCells = extraFields.map((field) =>
    enquiry.items.map((item) => cellFor(field, byId.get(item.lineItemId))),
  );
  const usedExtra = extraFields
    .map((field, index) => ({ field, cells: extraCells[index] ?? [] }))
    .filter((entry) => entry.cells.some((cell) => cell.trim()));

  return {
    columns: [
      ...fixedColumns,
      ...usedExtra.map((entry) => ({ key: entry.field.key, label: entry.field.label })),
    ],
    rows: fixedRows.map((row, rowIndex) => [
      ...row,
      ...usedExtra.map((entry) => entry.cells[rowIndex] ?? ""),
    ]),
    fixedColumnCount: fixedColumns.length,
    attachment: usedExtra.length > MAX_INLINE_EXTRA_COLUMNS,
  };
};

export const enquiryWorkbook = (content: EnquiryContent): Buffer => {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    content.columns.map((column) => column.label),
    ...content.rows,
  ]);
  XLSX.utils.book_append_sheet(book, sheet, "Enquiry");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" });
};
