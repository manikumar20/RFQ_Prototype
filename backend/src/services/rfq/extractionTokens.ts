export type ExtractionTokenUsage = {
  inputTokens: number;
  outputTokens: number;
  /** Model that produced the usage; priced as the extraction model when absent. */
  model?: string;
};

export const EXTRACTION_MODEL = "claude-sonnet-4-5";

/** List prices, USD per million tokens [input, output]. */
const PRICES: Record<string, [number, number]> = {
  "claude-sonnet-4-5": [3, 15],
  "claude-haiku-5-5": [0.1, 0.5],
};

export const emptyTokenUsage = (): ExtractionTokenUsage => ({
  inputTokens: 0,
  outputTokens: 0,
});

export const addTokenUsage = (
  total: ExtractionTokenUsage,
  next: ExtractionTokenUsage,
) => {
  total.inputTokens += next.inputTokens;
  total.outputTokens += next.outputTokens;
};

export const tokenUsageTotal = (usage: ExtractionTokenUsage) =>
  usage.inputTokens + usage.outputTokens;

export const tokenCostUsd = (usage: ExtractionTokenUsage) => {
  const [inputPrice, outputPrice] =
    PRICES[usage.model ?? EXTRACTION_MODEL] ?? PRICES[EXTRACTION_MODEL] ?? [3, 15];
  const cost =
    (usage.inputTokens / 1_000_000) * inputPrice +
    (usage.outputTokens / 1_000_000) * outputPrice;
  return Number(cost.toFixed(2));
};
