import { getPool } from "../_shared/index.js";
import type { AiCallOutcome } from "../../services/ai/callModel.js";

export type AiCallInput = {
  purpose: string;
  rfqId: number | null;
  promptVersion: string;
  model: string;
  /** Model named in the reply; empty when there was no reply. */
  modelVersion: string;
  mode: string;
  outcome: AiCallOutcome;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  durationMs: number;
  error: string;
};

export const insertAiCall = async (input: AiCallInput): Promise<number> => {
  const { rows } = await getPool().query<{ id: string }>(
    `
      INSERT INTO ai_calls (
        purpose, rfq_id, prompt_version, model, model_version, mode, outcome,
        input_tokens, output_tokens, cost_usd, duration_ms, error
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING id
    `,
    [
      input.purpose,
      input.rfqId,
      input.promptVersion,
      input.model,
      input.modelVersion,
      input.mode,
      input.outcome,
      input.inputTokens,
      input.outputTokens,
      input.costUsd,
      input.durationMs,
      input.error,
    ],
  );
  return Number(rows[0]?.id);
};

/** An email is read before its RFQ exists, so the call is linked afterwards. */
export const linkAiCallToRfq = async (callId: number, rfqId: number) => {
  await getPool().query(
    `UPDATE ai_calls SET rfq_id = $2 WHERE id = $1 AND rfq_id IS NULL`,
    [callId, rfqId],
  );
};
