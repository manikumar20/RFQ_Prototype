/**
 * What each Claude model costs and accepts. Prices are Anthropic list prices
 * in USD per million tokens. Check them against https://claude.com/pricing
 * when a model is added.
 */

type Price = { input: number; output: number };

type AiModel = {
  price: Price;
  /** Higher price for prompts above this many input tokens. */
  longPrompt?: { aboveTokens: number; price: Price };
  /** Accepts output_config.effort. */
  effort: boolean;
};

const AI_MODELS: Record<string, AiModel> = {
  "claude-sonnet-5-6": { price: { input: 2, output: 10 }, effort: true },
  "claude-haiku-5-5": {
    price: { input: 0.1, output: 0.5 },
    longPrompt: { aboveTokens: 100_000, price: { input: 0.5, output: 2.5 } },
    effort: true,
  },
  // Retired 2026-11-30. Kept so that costs of earlier calls can be worked out.
  "claude-sonnet-4-5": { price: { input: 3, output: 15 }, effort: false },
};

export const modelSupportsEffort = (model: string) =>
  AI_MODELS[model]?.effort ?? false;

/** Cost of one call, or null when the model's price is not known. */
export const modelCallCostUsd = (
  model: string,
  inputTokens: number,
  outputTokens: number,
): number | null => {
  const entry = AI_MODELS[model];
  if (!entry) return null;
  const price =
    entry.longPrompt && inputTokens > entry.longPrompt.aboveTokens
      ? entry.longPrompt.price
      : entry.price;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
};
