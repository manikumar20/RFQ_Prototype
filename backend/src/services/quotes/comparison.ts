import { UNIT_FACTORS } from "../../config/businessRules.js";
import { unitCodeFor } from "../../config/units.js";
import type { CompareInput, Comparison, Offer, Quote, QuoteLine } from "../../types/quotes.js";

/**
 * Compares confirmed quotes. Plain arithmetic, no AI and no clock: the same
 * input always gives the same result.
 */

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export const pairKey = (lineItemId: number, supplierId: number) => `${lineItemId}:${supplierId}`;

/** A printed number, or null. Zero is not a price, so callers treat it as missing. */
export const parseAmount = (printed: string): number | null => {
  let text = printed.replace(/[^\d.,-]/g, "").replace(/^[.,]+|[.,]+$/g, "");
  if (!/\d/.test(text) || text.includes("-")) return null;
  const comma = text.lastIndexOf(",");
  const dot = text.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    // The last separator is the decimal one.
    text = comma > dot ? text.replaceAll(".", "").replace(",", ".") : text.replaceAll(",", "");
  } else if (comma >= 0) {
    text = /^\d{1,3}(,\d{3})+$/.test(text) ? text.replaceAll(",", "") : text.replace(",", ".");
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
};

/** Price for one asked unit when the quote uses another unit; null when they differ in kind. */
export const convertPrice = (price: number, quoted: string, asked: string): number | null => {
  const from = unitCodeFor(quoted) || quoted.trim().toUpperCase();
  const to = unitCodeFor(asked) || asked.trim().toUpperCase();
  if (from === to) return price;
  const a = UNIT_FACTORS[from];
  const b = UNIT_FACTORS[to];
  return a && b && a.measure === b.measure ? (price * b.factor) / a.factor : null;
};

type Line = CompareInput["lines"][number];

export const compareQuotes = (input: CompareInput): Comparison => {
  const rateOf = (currency: string) =>
    currency === input.baseCurrency
      ? 1
      : (input.rates.find((rate) => rate.currency === currency)?.rate ?? null);

  /** Value of the goods on one line, in the quote's own currency. */
  const goodsOf = (line: Line, quoted: QuoteLine | undefined) => {
    const quantity = parseAmount(line.quantity);
    if (!quoted?.unitPrice || !quantity) return null;
    const price = convertPrice(quoted.unitPrice, quoted.unit, line.unit);
    return price === null ? null : price * quantity;
  };

  const offerFor = (line: Line, quote: Quote): Offer => {
    const quoted = quote.lines.find((row) => row.lineItemId === line.id);
    const rate = rateOf(quote.currency);
    const goods = goodsOf(line, quoted);
    const quoteGoods = input.lines.reduce(
      (sum, row) => sum + (goodsOf(row, quote.lines.find((entry) => entry.lineItemId === row.id)) ?? 0),
      0,
    );
    const inBase = (amount: number | null) =>
      amount === null || rate === null || goods === null
        ? null
        : amount * rate;
    const share = goods === null ? 0 : goods / quoteGoods;
    const freight = inBase(quote.freight === null ? null : quote.freight * share);
    const taxes = inBase(quote.taxes === null ? null : quote.taxes * share);
    const goodsBase = inBase(goods);
    const landed = goodsBase === null ? null : goodsBase + (freight ?? 0) + (taxes ?? 0);
    const quantity = parseAmount(line.quantity);

    const leftOut = !quoted?.unitPrice
      ? "Price missing."
      : !quote.currency
        ? "Currency missing."
        : rate === null
          ? `No exchange rate for ${quote.currency}.`
          : !quantity
            ? "The quantity on the RFQ is not a number."
            : goods === null
              ? `Units differ: ${line.unit || "none"} asked, ${quoted.unit || "none"} quoted.`
              : quoted.compliant === null
                ? "Compliance not checked."
                : !quoted.compliant
                  ? "Does not meet the specification."
                  : (input.barred[pairKey(line.id, quote.supplierId)] ?? "");

    return {
      quoteId: quote.id,
      supplierId: quote.supplierId,
      supplierName: quote.supplierName,
      unitPrice: quoted?.unitPrice ?? null,
      currency: quote.currency,
      goods: goodsBase === null ? null : round(goodsBase),
      freight: freight === null ? null : round(freight),
      taxes: taxes === null ? null : round(taxes),
      landedCost: landed === null ? null : round(landed),
      leadTimeDays: quoted?.leadTimeDays ?? null,
      compliant: quoted?.compliant ?? null,
      deviation: quoted?.deviation ?? "",
      leftOut,
      notes: [
        quote.freight === null && "Freight not stated, so not counted.",
        quote.taxes === null && "Taxes not stated, so not counted.",
        quoted && quoted.leadTimeDays === null && "Lead time not stated: no points for it.",
        quoted?.quantity && quantity && quoted.quantity !== quantity &&
          `Quoted for ${quoted.quantity}, ${quantity} needed.`,
      ].filter((note): note is string => Boolean(note)),
      score: null,
      components: null,
      rank: null,
    };
  };

  const lines = input.lines.map((line) => {
    const offers = input.quotes.map((quote) => offerFor(line, quote));
    const scored = offers.filter((offer) => !offer.leftOut);
    const cheapest = Math.min(...scored.map((offer) => offer.landedCost!));
    const fastest = Math.min(...scored.flatMap((offer) => offer.leadTimeDays ?? []));
    for (const offer of scored) {
      const lead =
        offer.leadTimeDays === null ? 0 : offer.leadTimeDays === 0 ? 1 : fastest / offer.leadTimeDays;
      offer.components = {
        landedCost: round(input.weights.landedCost * (cheapest / offer.landedCost!)),
        leadTime: round(input.weights.leadTime * lead),
      };
      offer.score = round(offer.components.landedCost + offer.components.leadTime);
    }
    scored
      .sort(
        (a, b) =>
          b.score! - a.score! || a.landedCost! - b.landedCost! || a.supplierId - b.supplierId,
      )
      .forEach((offer, index) => {
        offer.rank = index + 1;
      });
    return { ...line, offers: [...scored, ...offers.filter((offer) => offer.leftOut)] };
  });

  return {
    baseCurrency: input.baseCurrency,
    weights: input.weights,
    lines,
    suppliers: input.quotes.map(({ supplierId, supplierName }) => {
      const own = lines.flatMap((line) =>
        line.offers.filter((offer) => offer.supplierId === supplierId && offer.score !== null),
      );
      return {
        supplierId,
        supplierName,
        scoredLines: own.length,
        landedTotal: round(own.reduce((sum, offer) => sum + offer.landedCost!, 0)),
      };
    }),
  };
};
