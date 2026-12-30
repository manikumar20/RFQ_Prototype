import { withTransaction } from "../../db/_shared/index.js";
import { copyLineEvidence, setEvidenceValue } from "../../db/rfq/evidenceDb.js";
import {
  insertLineItem,
  listActiveLineItems,
  listLineItems,
  updateLineItem,
} from "../../db/rfq/rfqDb.js";
import type { RfqLineItem, RfqLineItemInput } from "../../types/rfq.js";
import { lineFieldValues } from "./fieldEvidence.js";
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

/** Item number and maker come from the reviewed line, so its review still holds. */
const syncSplitEvidence = async (lineItemId: number, input: RfqLineItemInput) => {
  const values = lineFieldValues(input);
  await setEvidenceValue(lineItemId, "line_no", values.line_no ?? "");
  await setEvidenceValue(lineItemId, "manufacturers", values.manufacturers ?? "");
};

export const splitMultiMakerLines = (rfqId: number): Promise<RfqLineItem[]> =>
  withTransaction(() => splitLines(rfqId));

const splitLines = async (rfqId: number): Promise<RfqLineItem[]> => {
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

    const firstInput = withSingleMaker(item, first, `${base}.1`);
    await updateLineItem(rfqId, item.id, firstInput);

    for (let index = 1; index < makers.length; index += 1) {
      const maker = makers[index];
      if (!maker) continue;
      const input = withSingleMaker(item, maker, `${base}.${index + 1}`);
      const option = await insertLineItem(
        rfqId,
        input,
        item.isDraft,
        item.sourceDocumentId,
        item.id,
      );
      await copyLineEvidence(item.id, option.id);
      await syncSplitEvidence(option.id, input);
    }
    await syncSplitEvidence(item.id, firstInput);
  }

  return listActiveLineItems(rfqId);
};
