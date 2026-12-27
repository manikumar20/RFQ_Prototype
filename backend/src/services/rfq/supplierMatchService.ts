import { findSupplierById } from "../../db/suppliers/supplierDb.js";
import { MASTER_STATUSES } from "../../types/masters.js";
import {
  deleteUnselectedSupplierMatches,
  findManufacturerIdByName,
  listEnquiriesForRfq,
  listLastTimeSuppliersForProduct,
  listSupplierMatchesForLines,
  listSuppliersForMakerPart,
  listSuppliersForProduct,
  replaceDraftEnquiries,
  setSupplierMatchStatus,
  upsertSupplierMatch,
} from "../../db/rfq/supplierMatchDb.js";
import {
  listSuppliersForCategory,
  listSuppliersForManufacturerGroup,
  manufacturerGroupIdsById,
  manufacturerGroupIdsByName,
} from "../../db/rfq/matchingDb.js";
import type {
  LineProductMatch,
  LineSupplierMatch,
  RfqLineItem,
  SupplierEnquiry,
} from "../../types/rfq.js";
import {
  FIELD_MATCH_ROLES,
  ITEM_SCOPE,
  type CustomMatchRole,
  type TemplateField,
} from "../../types/templates.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { sendEnquiryEmails } from "../mail/enquiryMailService.js";
import {
  ENQUIRY_STATUSES,
  PRODUCT_MATCH_STATUSES,
  SUPPLIER_MATCH_METHODS,
  SUPPLIER_MATCH_STATUSES,
} from "./rfqConstants.js";

export const selectedProductMatch = (
  item: RfqLineItem,
): LineProductMatch | undefined => {
  const matches = (item.productMatches ?? []).filter(
    (match) => match.productId,
  );
  return (
    matches.find(
      (match) => match.matchStatus === PRODUCT_MATCH_STATUSES.CONFIRMED,
    ) ?? matches[0]
  );
};

const addHits = (
  byId: Map<number, LineSupplierMatch>,
  hits: { supplierId: number; supplierName: string }[],
  method: LineSupplierMatch["matchMethod"],
  selected: boolean,
) => {
  hits.forEach((hit) => {
    if (byId.has(hit.supplierId)) return;
    byId.set(hit.supplierId, {
      supplierId: hit.supplierId,
      supplierName: hit.supplierName,
      matchMethod: method,
      matchStatus: selected
        ? SUPPLIER_MATCH_STATUSES.SELECTED
        : SUPPLIER_MATCH_STATUSES.SUGGESTED,
    });
  });
};

const extraString = (item: RfqLineItem, key: string) => {
  const value = item.extraFields?.[key];
  return typeof value === "string" ? value.trim() : "";
};

/** Every value this line has for template fields with the given match role. */
const roleValues = (
  item: RfqLineItem,
  fields: TemplateField[],
  role: CustomMatchRole,
): string[] => {
  const values = fields
    .filter((field) => field.matchRole === role)
    .flatMap((field) => {
      const value = item.extraFields?.[field.key];
      if (!value) return [];
      if (typeof value === "string") return [value];
      return value.map((entry) =>
        typeof entry === "string" ? entry : entry.value,
      );
    })
    .map((value) => value.trim())
    .filter(Boolean);
  return [...new Set(values)];
};

const hitsForEach = async (
  values: string[],
  lookup: (value: string) => Promise<SupplierHit[]>,
): Promise<SupplierHit[]> => {
  const hits: SupplierHit[] = [];
  for (const value of values) hits.push(...(await lookup(value)));
  return hits;
};

type SupplierHit = { supplierId: number; supplierName: string };

/**
 * Suppliers for a line, strongest evidence first:
 * catalogue product / last time -> (spares) parent OEM's spares channel ->
 * the maker's group -> maker + part -> category. Only the first tier that
 * finds anyone is pre-selected; manual picks are never removed.
 * Template fields feed the tiers by match role (Material Class and any
 * template-specific Category field feed the category tier, and so on).
 */
export const matchLineSuppliers = async (
  item: RfqLineItem,
  fields: TemplateField[],
): Promise<LineSupplierMatch[]> => {
  const product = selectedProductMatch(item);
  const manufacturerId =
    product?.manufacturerId ??
    (await findManufacturerIdByName(
      product?.manufacturerName || item.manufacturer,
    ));
  const partNumber = product?.partNumber || item.partNumber;
  const scope = extraString(item, "item_scope");
  const isSpare = scope === ITEM_SCOPE.PART || scope === ITEM_SCOPE.PARTIAL;

  const makerGroup = manufacturerId
    ? await manufacturerGroupIdsById(manufacturerId)
    : await manufacturerGroupIdsByName(item.manufacturer);
  const productHits = product?.productId
    ? await listSuppliersForProduct(product.productId)
    : [];
  const lastTimeHits = product?.productId
    ? await listLastTimeSuppliersForProduct(product.productId)
    : [];
  const parentOemHits = isSpare
    ? await hitsForEach(
        roleValues(item, fields, FIELD_MATCH_ROLES.PARENT_OEM),
        async (maker) =>
          listSuppliersForManufacturerGroup(
            await manufacturerGroupIdsByName(maker),
            true,
          ),
      )
    : [];
  const manufacturerHits = [
    ...(await listSuppliersForManufacturerGroup(makerGroup)),
    ...(await hitsForEach(
      roleValues(item, fields, FIELD_MATCH_ROLES.MAKER),
      async (maker) =>
        listSuppliersForManufacturerGroup(await manufacturerGroupIdsByName(maker)),
    )),
  ];
  const partHits = manufacturerId
    ? await listSuppliersForMakerPart(manufacturerId, partNumber)
    : [];
  const categoryHits = await hitsForEach(
    roleValues(item, fields, FIELD_MATCH_ROLES.CATEGORY),
    listSuppliersForCategory,
  );

  const byId = new Map<number, LineSupplierMatch>();
  addHits(byId, productHits, SUPPLIER_MATCH_METHODS.PRODUCT, true);
  addHits(byId, lastTimeHits, SUPPLIER_MATCH_METHODS.LAST_TIME, true);
  let found = productHits.length + lastTimeHits.length > 0;
  addHits(byId, parentOemHits, SUPPLIER_MATCH_METHODS.PARENT_OEM, !found);
  found ||= parentOemHits.length > 0;
  addHits(byId, manufacturerHits, SUPPLIER_MATCH_METHODS.MANUFACTURER, !found);
  found ||= manufacturerHits.length > 0;
  addHits(byId, partHits, SUPPLIER_MATCH_METHODS.PART, !found);
  found ||= partHits.length > 0;
  addHits(byId, categoryHits, SUPPLIER_MATCH_METHODS.CATEGORY, !found);

  const selected = [...byId.values()].filter(
    (match) => match.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED,
  );
  await deleteUnselectedSupplierMatches(
    item.id,
    selected.map((match) => match.supplierId),
  );
  for (const match of selected) {
    await upsertSupplierMatch(item.id, match);
  }
  return (await listSupplierMatchesForLines([item.id])).get(item.id) ?? [];
};

export const refreshVendorEnquiryPacks = async (
  items: RfqLineItem[],
  rfqId: number,
): Promise<SupplierEnquiry[]> => {
  const hasSelected = items.some((item) =>
    (item.supplierMatches ?? []).some(
      (match) => match.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED,
    ),
  );
  if (!hasSelected) {
    await replaceDraftEnquiries(rfqId, []);
    return listEnquiriesForRfq(rfqId);
  }
  return buildVendorEnquiries(items, rfqId);
};

export const matchRfqLineSuppliers = async (
  items: RfqLineItem[],
  fields: TemplateField[],
): Promise<void> => {
  for (const item of items) {
    await matchLineSuppliers(item, fields);
  }
};

export const selectLineSupplier = async (
  item: RfqLineItem,
  supplierId: number,
): Promise<LineSupplierMatch[]> => {
  const current =
    (await listSupplierMatchesForLines([item.id])).get(item.id) ?? [];
  const target = current.find((match) => match.supplierId === supplierId);
  if (!target) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Supplier is not linked to this line.",
      { code: "SUPPLIER_MATCH_MISSING" },
    );
  }
  // Tick or untick; an unticked supplier stays on the line but gets no enquiry.
  await setSupplierMatchStatus(
    item.id,
    supplierId,
    target.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED
      ? SUPPLIER_MATCH_STATUSES.UNSELECTED
      : SUPPLIER_MATCH_STATUSES.SELECTED,
  );
  return (await listSupplierMatchesForLines([item.id])).get(item.id) ?? [];
};

export const addManualLineSupplier = async (
  item: RfqLineItem,
  supplierId: number,
): Promise<LineSupplierMatch[]> => {
  const supplier = await findSupplierById(supplierId);
  if (!supplier || supplier.status !== MASTER_STATUSES.ACTIVE) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Select an active supplier.", {
      code: "SUPPLIER_NOT_FOUND",
    });
  }
  await upsertSupplierMatch(item.id, {
    supplierId: supplier.id,
    supplierName: supplier.name,
    matchMethod: SUPPLIER_MATCH_METHODS.MANUAL,
    matchStatus: SUPPLIER_MATCH_STATUSES.SELECTED,
  });
  await setSupplierMatchStatus(
    item.id,
    supplier.id,
    SUPPLIER_MATCH_STATUSES.SELECTED,
  );
  return (await listSupplierMatchesForLines([item.id])).get(item.id) ?? [];
};

const enquiryKey = (item: {
  productId: number | null;
  quantity: string;
  unitOfMeasure: string;
  lineItemId: number;
}) => {
  if (item.productId) {
    return `${item.productId}|${item.quantity.trim()}|${item.unitOfMeasure.trim()}`;
  }
  return `line:${item.lineItemId}`;
};

export const buildVendorEnquiries = async (
  items: RfqLineItem[],
  rfqId: number,
): Promise<SupplierEnquiry[]> => {
  const packs = new Map<
    number,
    {
      supplierId: number;
      items: {
        lineItemId: number;
        productId: number | null;
        quantity: string;
        unitOfMeasure: string;
      }[];
      keys: Set<string>;
    }
  >();

  items.forEach((item) => {
    const selected = (item.supplierMatches ?? []).filter(
      (match) => match.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED,
    );
    if (!selected.length) return;
    if (!item.quantity.trim()) {
      throw AppError(
        HTTP_STATUS.BAD_REQUEST,
        "Quantity is required before creating enquiries.",
        { code: "LINE_ITEM_QUANTITY_REQUIRED" },
      );
    }
    const product = selectedProductMatch(item);
    selected.forEach((match) => {
      const pack = packs.get(match.supplierId) ?? {
        supplierId: match.supplierId,
        items: [],
        keys: new Set<string>(),
      };
      const nextItem = {
        lineItemId: item.id,
        productId: product?.productId ?? null,
        quantity: item.quantity.trim(),
        unitOfMeasure: item.unitOfMeasure.trim(),
      };
      const key = enquiryKey(nextItem);
      if (!pack.keys.has(key)) {
        pack.keys.add(key);
        pack.items.push(nextItem);
      }
      packs.set(match.supplierId, pack);
    });
  });

  if (!packs.size) {
    throw AppError(HTTP_STATUS.BAD_REQUEST, "Select at least one supplier.", {
      code: "SUPPLIER_REQUIRED",
    });
  }

  return replaceDraftEnquiries(
    rfqId,
    [...packs.values()].map((pack) => ({
      supplierId: pack.supplierId,
      items: pack.items,
    })),
  );
};

export const sendVendorEnquiries = async (
  rfqId: number,
  userId: number,
  enquiryIds: number[],
): Promise<number> => {
  return sendEnquiryEmails(rfqId, userId, enquiryIds);
};
