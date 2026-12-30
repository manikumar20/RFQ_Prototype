import { modelCallCostUsd } from "../../config/aiModels.js";

export type ExtractionTokenUsage = {
  inputTokens: number;
  outputTokens: number;
  model?: string;
  /** Exact cost of the calls; null when a model's price is not known. */
  costUsd?: number | null;
};

export const emptyTokenUsage = (): ExtractionTokenUsage => ({
  inputTokens: 0,
  outputTokens: 0,
  costUsd: 0,
});

export const addTokenUsage = (
  total: ExtractionTokenUsage,
  next: ExtractionTokenUsage,
) => {
  const [before, added] = [tokenCostUsd(total), tokenCostUsd(next)];
  total.inputTokens += next.inputTokens;
  total.outputTokens += next.outputTokens;
  total.costUsd = before === null || added === null ? null : before + added;
};

export const tokenUsageTotal = (usage: ExtractionTokenUsage) =>
  usage.inputTokens + usage.outputTokens;

export const tokenCostUsd = (usage: ExtractionTokenUsage): number | null => {
  if (usage.costUsd !== undefined) return usage.costUsd;
  return usage.model
    ? modelCallCostUsd(usage.model, usage.inputTokens, usage.outputTokens)
    : null;
};
