import { getPool, withTransaction } from "../../db/_shared/index.js";
import type { RfqActivityEvent, RfqActivityType } from "../../types/rfq.js";
import {
  tokenCostUsd,
  tokenUsageTotal,
  type ExtractionTokenUsage,
} from "../../services/rfq/extractionTokens.js";

const pool = getPool();

const tokenFields = (usage?: ExtractionTokenUsage | null) => {
  if (!usage) {
    return {
      inputTokens: null,
      outputTokens: null,
      tokenUsage: null,
      tokenCost: null,
    };
  }
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    tokenUsage: tokenUsageTotal(usage),
    tokenCost: tokenCostUsd(usage),
  };
};

export const insertRfqActivity = async (input: {
  rfqId: number;
  eventType: string;
  data?: Record<string, unknown>;
  createdBy?: number | null;
  usage?: ExtractionTokenUsage | null;
}) => {
  const tokens = tokenFields(input.usage);
  // Callers ignore a failed log entry; that must not break their transaction.
  await withTransaction(() => pool.query(
    `
      INSERT INTO rfq_activity_logs (
        rfq_id,
        event_type,
        data,
        created_by,
        input_tokens,
        output_tokens,
        token_usage,
        token_cost
      )
      VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8)
    `,
    [
      input.rfqId,
      input.eventType,
      JSON.stringify(input.data ?? {}),
      input.createdBy ?? null,
      tokens.inputTokens,
      tokens.outputTokens,
      tokens.tokenUsage,
      tokens.tokenCost,
    ],
  ));
};

export const noteRfqActivity = async (
  rfqId: number,
  eventType: RfqActivityType,
  detail: string,
  createdBy: number | null,
  usage?: ExtractionTokenUsage | null,
  extra?: Record<string, unknown>,
) => {
  try {
    const tokens = tokenFields(usage);
    await insertRfqActivity({
      rfqId,
      eventType,
      data: {
        detail,
        ...extra,
        ...(tokens.tokenUsage === null
          ? {}
          : {
              inputTokens: tokens.inputTokens,
              outputTokens: tokens.outputTokens,
              tokenUsage: tokens.tokenUsage,
              tokenCost: tokens.tokenCost,
            }),
      },
      createdBy,
      usage,
    });
  } catch (error) {
    console.error("Failed to write RFQ activity.", error);
  }
};

const asCount = (value: number | string | null) => {
  if (value === null || value === undefined) return null;
  const count = Number(value);
  return Number.isFinite(count) ? count : null;
};

export const listRfqActivity = async (
  rfqId: number,
): Promise<RfqActivityEvent[]> => {
  const { rows } = await pool.query<{
    event_type: string;
    data: RfqActivityEvent["data"];
    created_at: string;
    input_tokens: number | string | null;
    output_tokens: number | string | null;
    token_usage: number | string | null;
    token_cost: number | string | null;
  }>(
    `
      SELECT event_type, data, created_at, input_tokens, output_tokens, token_usage, token_cost
      FROM rfq_activity_logs
      WHERE rfq_id = $1
      ORDER BY created_at ASC, id ASC
    `,
    [rfqId],
  );
  return rows.map((row) => ({
    eventType: row.event_type,
    data: row.data ?? {},
    createdAt: row.created_at,
    inputTokens: asCount(row.input_tokens),
    outputTokens: asCount(row.output_tokens),
    tokenUsage: asCount(row.token_usage),
    tokenCost: asCount(row.token_cost),
  }));
};

