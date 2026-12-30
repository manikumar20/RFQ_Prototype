import { searchProductMatchCandidates } from "../../db/products/productDb.js";
import {
  findProductCandidate,
  findRememberedProduct,
  rememberCustomerCode,
} from "../../db/rfq/matchingDb.js";
import {
  deleteProductMatchesBeyond,
  listProductMatchesForLines,
  upsertProductMatch,
} from "../../db/rfq/productMatchDb.js";
import type {
  LineManufacturerOption,
  LineProductMatch,
  ProductMatchCandidate,
  RfqLineItem,
} from "../../types/rfq.js";
import {
  FIELD_MATCH_ROLES,
  type TemplateField,
} from "../../types/templates.js";
import {
  pickCatalogMatchesWithClaude,
  type ClaudeMatchRequest,
} from "./claudeProductMatch.js";
import {
  PRODUCT_MATCH_METHODS,
  PRODUCT_MATCH_STATUSES,
} from "./rfqConstants.js";

const emptyMatch = (optionIndex: number): LineProductMatch => ({
  optionIndex,
  productId: null,
  manufacturerId: null,
  productName: "",
  manufacturerName: "",
  partNumber: "",
  matchMethod: PRODUCT_MATCH_METHODS.NONE,
  matchStatus: PRODUCT_MATCH_STATUSES.NONE,
});

const matchKey = (lineItemId: number, optionIndex: number) =>
  `${lineItemId}:${optionIndex}`;

const optionsForMatch = (item: RfqLineItem): LineManufacturerOption[] => {
  const options = (item.manufacturers ?? []).filter(
    (option) => option.name.trim() || option.partNumber.trim(),
  );
  if (options.length) return options;
  if (item.manufacturer.trim() || item.partNumber.trim()) {
    return [{ name: item.manufacturer, partNumber: item.partNumber }];
  }
  return [{ name: "", partNumber: "" }];
};

const toSavedMatch = (
  optionIndex: number,
  candidate: ProductMatchCandidate,
  method: LineProductMatch["matchMethod"],
): LineProductMatch => ({
  optionIndex,
  productId: candidate.productId,
  manufacturerId: candidate.manufacturerId,
  productName: candidate.productName,
  manufacturerName: candidate.manufacturerName,
  partNumber: candidate.partNumber,
  matchMethod: method,
  matchStatus: PRODUCT_MATCH_STATUSES.SUGGESTED,
});

const findCandidate = (
  candidates: ProductMatchCandidate[],
  productId: number | null,
  manufacturerId: number | null,
) =>
  candidates.find(
    (candidate) =>
      candidate.productId === productId &&
      candidate.manufacturerId === manufacturerId,
  );

const extraText = (item: RfqLineItem, key: string) => {
  const value = item.extraFields?.[key];
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value
      .map((entry) =>
        typeof entry === "string" ? entry : `${entry.name}: ${entry.value}`,
      )
      .join("; ");
  }
  return "";
};

/**
 * Template fields that help the picker tell similar candidates apart:
 * the catalogue ones below plus any template-specific "product detail" field.
 */
const MATCH_DETAILS_MAX_CHARS = 800;

const matchDetails = (item: RfqLineItem, fields: TemplateField[]) =>
  [
    ["Class", "material_class"],
    ["IMPA", "impa_code"],
    ["Specs", "specifications"],
    ["Standards", "standards_compliance"],
    ["OEM model", "oem_model_number"],
    ["Equipment", "equipment_name"],
    ["Equipment maker", "equipment_manufacturer"],
    ["Scope", "item_scope"],
    ...fields
      .filter(
        (field) =>
          field.isCustom && field.matchRole === FIELD_MATCH_ROLES.DESCRIPTIVE,
      )
      .map((field) => [field.label, field.key]),
  ]
    .map(([label, key]) => {
      const value = extraText(item, key ?? "");
      return value ? `${label}: ${value}` : "";
    })
    .filter(Boolean)
    .join(" | ")
    .slice(0, MATCH_DETAILS_MAX_CHARS);

export type MatchContext = {
  /** Normalised customer name; enables customer material-code memory. */
  customerKey?: string;
  /** The RFQ's template fields. */
  fields?: TemplateField[];
};

export const matchLineItemProducts = async (
  item: RfqLineItem,
  context: MatchContext = {},
): Promise<LineProductMatch[]> => {
  const options = optionsForMatch(item);
  const existing =
    (await listProductMatchesForLines([item.id])).get(item.id) ?? [];
  const byIndex = new Map(
    existing.map((match) => [match.optionIndex, match] as const),
  );

  const pending: {
    optionIndex: number;
    candidates: ProductMatchCandidate[];
  }[] = [];
  const saved: LineProductMatch[] = [];

  // Same customer code as a product confirmed on an earlier RFQ: reuse it.
  const remembered =
    options.length === 1 &&
    byIndex.get(0)?.matchStatus !== PRODUCT_MATCH_STATUSES.CONFIRMED
      ? await findRememberedProduct(context.customerKey ?? "", [
          extraText(item, "material_code"),
          extraText(item, "old_material_code"),
        ])
      : undefined;
  const rememberedCandidate = remembered
    ? await findProductCandidate(remembered.productId, remembered.manufacturerId)
    : undefined;

  for (let optionIndex = 0; optionIndex < options.length; optionIndex += 1) {
    const option = options[optionIndex] ?? { name: "", partNumber: "" };
    const current = byIndex.get(optionIndex);
    if (optionIndex === 0 && rememberedCandidate) {
      saved.push(
        await upsertProductMatch(
          item.id,
          toSavedMatch(0, rememberedCandidate, PRODUCT_MATCH_METHODS.MEMORY),
        ),
      );
      continue;
    }
    const sameConfirmed =
      current?.matchStatus === PRODUCT_MATCH_STATUSES.CONFIRMED &&
      current.manufacturerName.trim().toLowerCase() ===
        option.name.trim().toLowerCase() &&
      current.partNumber.trim().toLowerCase() ===
        option.partNumber.trim().toLowerCase();
    if (sameConfirmed && current) {
      saved.push(current);
      continue;
    }

    const candidates = await searchProductMatchCandidates({
      manufacturer: option.name,
      partNumber: option.partNumber,
      description: item.description,
      productName: item.productName,
      oemPartNumber: extraText(item, "oem_part_number"),
      model: extraText(item, "oem_model_number"),
    });
    const exact = candidates.filter((candidate) => candidate.exact);
    if (exact.length === 1 && exact[0]) {
      const next = await upsertProductMatch(
        item.id,
        toSavedMatch(optionIndex, exact[0], PRODUCT_MATCH_METHODS.SQL),
      );
      saved.push(next);
      continue;
    }
    if (!candidates.length) {
      saved.push(await upsertProductMatch(item.id, emptyMatch(optionIndex)));
      continue;
    }
    pending.push({ optionIndex, candidates });
  }

  if (pending.length) {
    const requests: ClaudeMatchRequest[] = pending.map((entry) => {
      const option = options[entry.optionIndex] ?? {
        name: "",
        partNumber: "",
      };
      return {
        key: matchKey(item.id, entry.optionIndex),
        customerItemNumber: item.customerItemNumber,
        description: item.description,
        productName: item.productName,
        manufacturer: option.name,
        partNumber: option.partNumber,
        details: matchDetails(item, context.fields ?? []),
        candidates: entry.candidates,
      };
    });
    const picks = await pickCatalogMatchesWithClaude(requests, item.rfqId);
    const pickByKey = new Map(picks.map((pick) => [pick.key, pick] as const));

    for (const entry of pending) {
      const pick = pickByKey.get(matchKey(item.id, entry.optionIndex));
      const candidate = pick
        ? findCandidate(entry.candidates, pick.productId, pick.manufacturerId)
        : undefined;
      const next = await upsertProductMatch(
        item.id,
        candidate
          ? toSavedMatch(
              entry.optionIndex,
              candidate,
              PRODUCT_MATCH_METHODS.CLAUDE,
            )
          : emptyMatch(entry.optionIndex),
      );
      saved.push(next);
    }
  }

  await deleteProductMatchesBeyond(item.id, options.length);
  return saved.sort((left, right) => left.optionIndex - right.optionIndex);
};

export const matchRfqLineProducts = async (
  items: RfqLineItem[],
  context: MatchContext = {},
): Promise<void> => {
  for (const item of items) {
    await matchLineItemProducts(item, context);
  }
};

/** After a user confirms a match, remember it for this customer's material codes. */
export const rememberConfirmedMatch = async (
  item: RfqLineItem,
  match: LineProductMatch,
  context: MatchContext,
): Promise<void> => {
  if (!context.customerKey || !match.productId) return;
  for (const code of [
    extraText(item, "material_code"),
    extraText(item, "old_material_code"),
  ]) {
    if (code) {
      await rememberCustomerCode(
        context.customerKey,
        code,
        match.productId,
        match.manufacturerId,
      );
    }
  }
};

export const confirmLineProductMatch = async (
  item: RfqLineItem,
  optionIndex: number,
): Promise<LineProductMatch[]> => {
  const current =
    (await listProductMatchesForLines([item.id])).get(item.id) ?? [];
  const target = current.find((match) => match.optionIndex === optionIndex);
  if (!target?.productId) return current;
  await upsertProductMatch(item.id, {
    ...target,
    matchStatus: PRODUCT_MATCH_STATUSES.CONFIRMED,
  });
  return (await listProductMatchesForLines([item.id])).get(item.id) ?? [];
};
