import type { LineManufacturerOption } from "../../types/rfq.js";

export const normalizeManufacturerOptions = (
  options: LineManufacturerOption[] | undefined,
  manufacturer = "",
  partNumber = "",
): LineManufacturerOption[] => {
  const fromOptions = (options ?? [])
    .map((option) => ({
      name: option.name.trim(),
      partNumber: option.partNumber.trim(),
    }))
    .filter((option) => option.name || option.partNumber);
  if (fromOptions.length) return fromOptions;

  const name = manufacturer.trim();
  const part = partNumber.trim();
  if (!name && !part) return [];
  return [{ name, partNumber: part }];
};

export const withManufacturerOptions = <
  T extends {
    manufacturers?: LineManufacturerOption[];
    manufacturer: string;
    partNumber: string;
  },
>(
  item: T,
): T => {
  const manufacturers = normalizeManufacturerOptions(
    item.manufacturers,
    item.manufacturer,
    item.partNumber,
  );
  return {
    ...item,
    manufacturers,
    manufacturer: manufacturers[0]?.name ?? "",
    partNumber: manufacturers[0]?.partNumber ?? "",
  };
};
