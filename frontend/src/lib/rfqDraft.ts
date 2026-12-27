import {
  ENQUIRY_STATUSES,
  LINE_ENQUIRY_STATES,
  LINE_PROGRESS_FILTER_STATES,
  PRODUCT_MATCH_STATUSES,
  type LineEnquiryState,
  type LineProgressFilter,
  SUPPLIER_MATCH_STATUSES,
} from "@/constants/rfq";
import { toDateInputValue } from "@/lib/dates";
import {
  extraValueIsEmpty,
  normalizeExtraValue,
  pickExtraFields,
} from "@/lib/extraFields";
import { displayValue } from "@/lib/format";
import type {
  LineItemInactiveReason,
  LineProductMatch,
  LineSupplierMatch,
  RfqDetail,
  RfqDocument,
  RfqHeaderInput,
  RfqLineItem,
  RfqLineItemInput,
  SupplierEnquiry,
} from "@/types/rfq";

export type DraftLine = RfqLineItemInput & {
  id: number | null;
  key: string;
  open: boolean;
  productMatches: LineProductMatch[];
  supplierMatches: LineSupplierMatch[];
  isActive: boolean;
  inactiveReason: LineItemInactiveReason | "";
  supersededBy: number | null;
  missingRequiredFields: string[];
};

const lineStateFromItem = (item: RfqLineItem) => ({
  isActive: item.isActive !== false,
  inactiveReason: item.inactiveReason ?? "",
  supersededBy: item.supersededBy ?? null,
  missingRequiredFields: item.missingRequiredFields ?? [],
});

export type PagedSlice<T> = {
  page: number;
  items: T[];
  total: number;
};

export const emptyManufacturer = () => ({ name: "", partNumber: "" });

export const emptyLine = (): RfqLineItemInput => ({
  customerItemNumber: "",
  description: "",
  productName: "",
  manufacturers: [],
  manufacturer: "",
  partNumber: "",
  quantity: "",
  unitOfMeasure: "",
  currency: "",
  technicalSpecification: "",
});

export const headerFromRfq = (rfq: RfqDetail): RfqHeaderInput => ({
  customerRfqNumber: rfq.customerRfqNumber ?? "",
  customer: rfq.customer ?? "",
  companyName: rfq.companyName ?? "",
  deliveryAddress: rfq.deliveryAddress ?? "",
  receivedDate: toDateInputValue(rfq.receivedDate),
  closingDate: toDateInputValue(rfq.closingDate),
  closingTime: rfq.closingTime ?? "",
  deliveryDate: toDateInputValue(rfq.deliveryDate),
  docNumber: rfq.docNumber ?? "",
  buyerEmail: rfq.buyerEmail ?? "",
  deliveryLocation: rfq.deliveryLocation ?? "",
});

export const lineFromItem = (item: RfqLineItem): RfqLineItemInput => {
  const manufacturers =
    item.manufacturers && item.manufacturers.length > 0
      ? item.manufacturers
      : item.manufacturer || item.partNumber
        ? [{ name: item.manufacturer, partNumber: item.partNumber }]
        : [];
  return {
    customerItemNumber: item.customerItemNumber,
    description: item.description,
    productName: item.productName ?? "",
    manufacturers,
    manufacturer: manufacturers[0]?.name ?? "",
    partNumber: manufacturers[0]?.partNumber ?? "",
    quantity: item.quantity,
    unitOfMeasure: item.unitOfMeasure,
    currency: item.currency,
    technicalSpecification: item.technicalSpecification,
    extraFields: item.extraFields ?? {},
  };
};

export const toDraftLine = (item: RfqLineItem): DraftLine => ({
  ...lineFromItem(item),
  ...lineStateFromItem(item),
  id: item.id,
  key: String(item.id),
  open: false,
  productMatches: item.productMatches ?? [],
  supplierMatches: item.supplierMatches ?? [],
});

export const replaceServerLines = (
  current: DraftLine[],
  incoming: RfqLineItem[],
): DraftLine[] => {
  const localNew = current.filter((line) => line.id === null);
  const byId = new Map(
    current.flatMap((line) =>
      line.id === null ? [] : [[line.id, line] as const],
    ),
  );
  const merged = incoming.map((item) => {
    const existing = byId.get(item.id);
    if (!existing) return toDraftLine(item);
    return {
      ...existing,
      ...lineFromItem(item),
      ...lineStateFromItem(item),
      id: item.id,
      key: existing.key,
      open: existing.open,
      productMatches: item.productMatches ?? [],
      supplierMatches: item.supplierMatches ?? [],
    };
  });
  return [...merged, ...localNew];
};

/** Active / required-field state from the server, keeping unsaved edits. */
export const mergeLineStates = (
  current: DraftLine[],
  incoming: RfqLineItem[],
): DraftLine[] => {
  const byId = new Map(incoming.map((item) => [item.id, item]));
  return current.map((line) => {
    const item = line.id === null ? undefined : byId.get(line.id);
    return item ? { ...line, ...lineStateFromItem(item) } : line;
  });
};

export const mergeIncomingDocuments = (
  current: RfqDocument[],
  incoming: RfqDocument[],
) => {
  const byId = new Map(current.map((doc) => [doc.id, doc]));
  incoming.forEach((doc) => byId.set(doc.id, doc));
  return [...byId.values()].sort((a, b) => b.id - a.id);
};

export const newDraftLine = (index: number): DraftLine => ({
  ...emptyLine(),
  id: null,
  key: `new-${Date.now()}-${index}`,
  open: true,
  productMatches: [],
  supplierMatches: [],
  isActive: true,
  inactiveReason: "",
  supersededBy: null,
  missingRequiredFields: [],
});

/** extraKeys: the RFQ template's optional field keys (none: extraFields is not sent). */
export const linePayload = (
  line: DraftLine,
  extraKeys: string[] = [],
): RfqLineItemInput => {
  const manufacturers = (line.manufacturers ?? []).filter(
    (option) => option.name.trim() || option.partNumber.trim(),
  );
  return {
    ...(extraKeys.length > 0
      ? { extraFields: pickExtraFields(line.extraFields, extraKeys) }
      : {}),
    customerItemNumber: line.customerItemNumber,
    description: line.description,
    productName: line.productName,
    manufacturers,
    manufacturer: manufacturers[0]?.name ?? "",
    partNumber: manufacturers[0]?.partNumber ?? "",
    quantity: line.quantity,
    unitOfMeasure: line.unitOfMeasure,
    currency: line.currency,
    technicalSpecification: line.technicalSpecification,
  };
};

export const lineSignature = (
  input: RfqLineItemInput,
  extraKeys: string[] = [],
) =>
  JSON.stringify({
    extraFields: extraKeys.map((key) =>
      normalizeExtraValue(input.extraFields?.[key]),
    ),
    customerItemNumber: input.customerItemNumber.trim(),
    description: input.description.trim(),
    productName: input.productName.trim(),
    manufacturers: (input.manufacturers ?? [])
      .filter((option) => option.name.trim() || option.partNumber.trim())
      .map((option) => ({
        name: option.name.trim(),
        partNumber: option.partNumber.trim(),
      })),
    quantity: input.quantity.trim(),
    unitOfMeasure: input.unitOfMeasure.trim(),
    currency: input.currency.trim(),
    technicalSpecification: input.technicalSpecification.trim(),
  });

export const headerSignature = (input: RfqHeaderInput) =>
  JSON.stringify({
    customerRfqNumber: input.customerRfqNumber.trim(),
    customer: input.customer.trim(),
    companyName: input.companyName.trim(),
    deliveryAddress: input.deliveryAddress.trim(),
    receivedDate: input.receivedDate.trim(),
    closingDate: input.closingDate.trim(),
    closingTime: input.closingTime.trim(),
    deliveryDate: input.deliveryDate.trim(),
    docNumber: input.docNumber.trim(),
    buyerEmail: input.buyerEmail.trim(),
    deliveryLocation: input.deliveryLocation.trim(),
  });

export const isBlankLine = (line: RfqLineItemInput) =>
  !line.customerItemNumber.trim() &&
  !line.description.trim() &&
  !line.productName.trim() &&
  !(line.manufacturers ?? []).some(
    (option) => option.name.trim() || option.partNumber.trim(),
  ) &&
  !line.manufacturer.trim() &&
  !line.partNumber.trim() &&
  !line.quantity.trim() &&
  !line.unitOfMeasure.trim() &&
  !line.currency.trim() &&
  !line.technicalSpecification.trim() &&
  Object.values(line.extraFields ?? {}).every(extraValueIsEmpty);

export const lineFieldErrors = (line: RfqLineItemInput) => ({
  description: line.description.trim() ? "" : "Short Description is required.",
  quantity: line.quantity.trim() ? "" : "Quantity is required.",
});

export const nextUnusedItemNumber = (used: string[]) => {
  const taken = new Set(used.map((value) => value.trim()).filter(Boolean));
  let n = 1;
  while (taken.has(String(n))) n += 1;
  return String(n);
};

export const manufacturerCount = (line: DraftLine) =>
  (line.manufacturers ?? []).filter(
    (option) => option.name.trim() || option.partNumber.trim(),
  ).length || (line.manufacturer.trim() ? 1 : 0);

export const catalogProductMatches = (line: DraftLine) =>
  line.productMatches.filter((match) => match.productId);

export const selectedSupplierMatches = (line: DraftLine) =>
  line.supplierMatches.filter(
    (match) => match.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED,
  );

/** Line item id -> suppliers its enquiry has been sent to. */
export const sentSuppliersByLine = (enquiries: SupplierEnquiry[] = []) => {
  const sent = new Map<number, Set<number>>();
  enquiries
    .filter((enquiry) => enquiry.status === ENQUIRY_STATUSES.SENT)
    .forEach((enquiry) =>
      enquiry.items.forEach((item) => {
        const suppliers = sent.get(item.lineItemId) ?? new Set<number>();
        suppliers.add(enquiry.supplierId);
        sent.set(item.lineItemId, suppliers);
      }),
    );
  return sent;
};

export const lineEnquiryState = (
  line: DraftLine,
  sentByLine: Map<number, Set<number>>,
): LineEnquiryState => {
  const selected = selectedSupplierMatches(line);
  if (selected.length === 0) return LINE_ENQUIRY_STATES.NO_MATCH;
  const sent = line.id === null ? undefined : sentByLine.get(line.id);
  const sentCount = selected.filter((match) =>
    sent?.has(match.supplierId),
  ).length;
  if (sentCount === 0) return LINE_ENQUIRY_STATES.READY;
  return sentCount === selected.length
    ? LINE_ENQUIRY_STATES.SENT
    : LINE_ENQUIRY_STATES.PARTLY_SENT;
};

export const catalogNeedsPick = (line: DraftLine) => {
  const options = catalogProductMatches(line);
  if (options.length <= 1) return false;
  return !options.some(
    (match) => match.matchStatus === PRODUCT_MATCH_STATUSES.CONFIRMED,
  );
};

export const lineNeedsSupplierReview = (line: DraftLine) =>
  catalogProductMatches(line).length === 0 ||
  catalogNeedsPick(line) ||
  selectedSupplierMatches(line).length === 0;

export const selectedCatalogMatch = (line: DraftLine) => {
  const matches = catalogProductMatches(line);
  if (matches.length === 0) return null;
  const confirmed = matches.find(
    (match) => match.matchStatus === PRODUCT_MATCH_STATUSES.CONFIRMED,
  );
  if (confirmed) return confirmed;
  if (catalogNeedsPick(line)) return null;
  return (
    [...matches].sort(
      (left, right) => left.optionIndex - right.optionIndex,
    )[0] ?? null
  );
};

export const selectedCatalogLabel = (line: DraftLine) => {
  const match = selectedCatalogMatch(line);
  if (!match?.productId) return displayValue(line.productName);
  return displayValue(match.productName || line.productName);
};

export const lineMatchesQuery = (line: DraftLine, query: string) => {
  if (!query) return true;
  const catalogNames = catalogProductMatches(line).map(
    (match) => match.productName,
  );
  return [line.customerItemNumber, line.productName, ...catalogNames]
    .join(" ")
    .toLowerCase()
    .includes(query);
};

export const supplierLineMatchesQuery = (line: DraftLine, query: string) => {
  if (lineMatchesQuery(line, query)) return true;
  return line.supplierMatches.some((match) =>
    match.supplierName.toLowerCase().includes(query),
  );
};

export const documentMatchesQuery = (
  doc: { fileName: string; documentType: string; uploadedByName: string },
  query: string,
) => {
  if (!query) return true;
  return [doc.fileName, doc.documentType, doc.uploadedByName]
    .join(" ")
    .toLowerCase()
    .includes(query);
};

export const pagedSlice = <T>(
  items: T[],
  page: number,
  pageSize: number,
): PagedSlice<T> => {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize) || 1);
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    page: safePage,
    items: items.slice(start, start + pageSize),
    total: items.length,
  };
};

/** Lines counted by an enquiry progress filter (shown in its dropdown). */
export const progressCount = (
  counts: Record<LineEnquiryState, number>,
  filter: LineProgressFilter,
) =>
  LINE_PROGRESS_FILTER_STATES[filter].reduce(
    (total, state) => total + counts[state],
    0,
  );
