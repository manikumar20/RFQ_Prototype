import { getPool } from "../_shared/index.js";
import type { Allocation, CompareInput, Comparison, FxRate, Quote, QuoteInput, QuoteLine } from "../../types/quotes.js";

const num = (value: string | null) => (value === null ? null : Number(value));

/** Every quote of the RFQ, newest revision first. */
export const listQuotes = async (rfqId: number): Promise<Quote[]> => {
  const { rows } = await getPool().query(
    `SELECT q.*, q.valid_until::text AS valid_until, s.name AS supplier_name,
       COALESCE((SELECT jsonb_agg(l ORDER BY l.line_id) FROM quote_lines l WHERE l.quote_id = q.id), '[]') AS lines
     FROM quotes q JOIN suppliers s ON s.id = q.supplier_id
     WHERE q.rfq_id = $1 ORDER BY q.enquiry_id, q.revision DESC`,
    [rfqId],
  );
  return rows.map((row) => ({
    id: row.id,
    rfqId: row.rfq_id,
    enquiryId: row.enquiry_id,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    replyId: row.reply_id,
    revision: row.revision,
    status: row.status,
    currency: row.currency,
    validUntil: row.valid_until,
    deliveryTerms: row.delivery_terms,
    paymentTerms: row.payment_terms,
    freight: num(row.freight),
    taxes: num(row.taxes),
    exclusions: row.exclusions,
    sourceName: row.source_name,
    confirmedBy: row.confirmed_by,
    lines: (row.lines as Record<string, never>[]).map((line) => ({
      lineItemId: line.line_id,
      unitPrice: num(line.unit_price),
      quantity: num(line.quantity),
      unit: line.unit,
      leadTimeDays: line.lead_time_days,
      deviation: line.deviation,
      compliant: line.compliant,
      sourceText: line.source_text,
    })),
  }));
};

const saveLines = async (quoteId: number, lines: (Omit<QuoteLine, "sourceText"> & { sourceText?: string })[]) => {
  for (const line of lines) {
    await getPool().query(
      `INSERT INTO quote_lines
         (quote_id, line_id, unit_price, quantity, unit, lead_time_days, deviation, compliant, source_text)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, ''))
       ON CONFLICT (quote_id, line_id) DO UPDATE SET unit_price = $3, quantity = $4, unit = $5,
         lead_time_days = $6, deviation = $7, compliant = $8`,
      [
        quoteId, line.lineItemId, line.unitPrice, line.quantity, line.unit,
        line.leadTimeDays, line.deviation, line.compliant, line.sourceText ?? null,
      ],
    );
  }
};

const termValues = (input: QuoteInput) => [
  input.currency, input.validUntil, input.deliveryTerms, input.paymentTerms,
  input.freight, input.taxes, input.exclusions,
];

export const insertQuote = async (
  owner: { rfqId: number; enquiryId: number; supplierId: number; replyId: number | null; sourceName: string },
  input: Omit<QuoteInput, "lines"> & { lines: QuoteLine[] },
): Promise<number> => {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO quotes (rfq_id, enquiry_id, supplier_id, reply_id, source_name, revision,
       currency, valid_until, delivery_terms, payment_terms, freight, taxes, exclusions)
     VALUES ($1, $2, $3, $4, $5,
       (SELECT COALESCE(MAX(revision), 0) + 1 FROM quotes WHERE enquiry_id = $2),
       $6, $7, $8, $9, $10, $11, $12)
     RETURNING id`,
    [owner.rfqId, owner.enquiryId, owner.supplierId, owner.replyId, owner.sourceName, ...termValues(input)],
  );
  await saveLines(rows[0]!.id, input.lines);
  return rows[0]!.id;
};

export const confirmQuoteRow = async (quoteId: number, input: QuoteInput, userId: number) => {
  await getPool().query(
    `UPDATE quotes SET currency = $2, valid_until = $3, delivery_terms = $4, payment_terms = $5,
       freight = $6, taxes = $7, exclusions = $8, status = 'CONFIRMED', confirmed_by = $9, confirmed_at = NOW()
     WHERE id = $1`,
    [quoteId, ...termValues(input), userId],
  );
  await saveLines(quoteId, input.lines);
};

/** The newest rate of each currency. */
export const listFxRates = async (): Promise<FxRate[]> => {
  const { rows } = await getPool().query(
    `SELECT DISTINCT ON (currency) id, currency, rate, rate_date::text AS rate_date, source
     FROM fx_rates ORDER BY currency, rate_date DESC, id DESC`,
  );
  return rows.map((row) => ({
    id: row.id,
    currency: row.currency,
    rate: Number(row.rate),
    rateDate: row.rate_date,
    source: row.source,
  }));
};

export const insertFxRate = async (input: Omit<FxRate, "id">, userId: number | null): Promise<number> => {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO fx_rates (currency, rate, rate_date, source, created_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [input.currency, input.rate, input.rateDate, input.source, userId],
  );
  return rows[0]!.id;
};

export type Award = {
  id: number;
  evaluationId: number;
  allocations: Allocation[];
  input: CompareInput;
  result: Comparison;
};

/** The newest award of the RFQ with what it was based on. */
export const latestAward = async (rfqId: number): Promise<Award | undefined> => {
  const { rows } = await getPool().query(
    `SELECT a.id, a.evaluation_id, a.allocations, e.input, e.result
     FROM awards a JOIN evaluations e ON e.id = a.evaluation_id
     WHERE a.rfq_id = $1 ORDER BY a.id DESC LIMIT 1`,
    [rfqId],
  );
  const row = rows[0];
  return row && {
    id: row.id,
    evaluationId: row.evaluation_id,
    allocations: row.allocations,
    input: row.input,
    result: row.result,
  };
};

export const insertAward = async (
  rfqId: number,
  allocations: Allocation[],
  input: CompareInput,
  result: Comparison,
  userId: number,
): Promise<number> => {
  const { rows } = await getPool().query<{ id: number }>(
    `WITH e AS (
       INSERT INTO evaluations (rfq_id, input, result, created_by) VALUES ($1, $2, $3, $5) RETURNING id
     )
     INSERT INTO awards (rfq_id, evaluation_id, allocations, created_by)
     SELECT $1, e.id, $4, $5 FROM e RETURNING id`,
    [rfqId, JSON.stringify(input), JSON.stringify(result), JSON.stringify(allocations), userId],
  );
  return rows[0]!.id;
};

export const setAwardTask = async (awardId: number, taskId: number) => {
  await getPool().query("UPDATE awards SET approval_task_id = $2 WHERE id = $1", [awardId, taskId]);
};
