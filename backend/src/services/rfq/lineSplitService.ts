import {
  insertLineItem,
  listActiveLineItems,
  listLineItems,
  updateLineItem,
} from "../../db/rfq/rfqDb.js";
import type { RfqLineItem, RfqLineItemInput } from "../../types/rfq.js";
import { normalizeManufacturerOptions } from "./lineManufacturers.js";

const toLineItemInput = (item: RfqLineItem): RfqLineItemInput => ({
  customerItemNumber: item.customerItemNumber,
  description: item.description,
  productName: item.productName,
  manufacturers: item.manufacturers ?? [],
  manufacturer: item.manufacturer,
  partNumber: item.partNumber,
  quantity: item.quantity,
  unitOfMeasure: item.unitOfMeasure,
  currency: item.currency,
  technicalSpecification: item.technicalSpecification,
  extraFields: item.extraFields,
});

const withSingleMaker = (
  item: RfqLineItem,
  maker: { name: string; partNumber: string },
  customerItemNumber: string,
): RfqLineItemInput => ({
  ...toLineItemInput(item),
  customerItemNumber,
  manufacturers: [maker],
  manufacturer: maker.name,
  partNumber: maker.partNumber,
});

export const splitMultiMakerLines = async (
  rfqId: number,
): Promise<RfqLineItem[]> => {
  const items = await listLineItems(rfqId);
  const parentsWithChildren = new Set(
    items
      .map((item) => item.parentLineId)
      .filter((id): id is number => id !== null),
  );

  for (const item of items) {
    if (!item.isActive) continue;
    if (item.parentLineId) continue;
    if (parentsWithChildren.has(item.id)) continue;
    const makers = normalizeManufacturerOptions(
      item.manufacturers,
      item.manufacturer,
      item.partNumber,
    );
    if (makers.length <= 1) continue;

    const base = item.customerItemNumber.trim() || String(item.id);
    const first = makers[0];
    if (!first) continue;

    await updateLineItem(
      rfqId,
      item.id,
      withSingleMaker(item, first, `${base}.1`),
    );

    for (let index = 1; index < makers.length; index += 1) {
      const maker = makers[index];
      if (!maker) continue;
      await insertLineItem(
        rfqId,
        withSingleMaker(item, maker, `${base}.${index + 1}`),
        item.isDraft,
        item.sourceDocumentId,
        item.id,
      );
    }
  }

  return listActiveLineItems(rfqId);
};
