import { useState } from "react";
import { Field } from "@/components/feedback/PageStatus";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StateBadge } from "@/components/ui/state-badge";
import { cn } from "@/lib/utils";
import type { Quote, QuoteLine, QuotesView } from "@/types/quotes";

const show = (value: number | null) => (value === null ? "" : String(value));

/** Empty stays empty; anything that is not a number is reported, not guessed. */
const read = (value: string) => {
  if (!value.trim()) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`"${value}" is not a valid number.`);
  return number;
};

type LineDraft = Record<"unitPrice" | "quantity" | "leadTimeDays" | "unit" | "deviation" | "compliant", string>;

const draftOf = (line: QuoteLine): LineDraft => ({
  unitPrice: show(line.unitPrice),
  quantity: show(line.quantity),
  leadTimeDays: show(line.leadTimeDays),
  unit: line.unit,
  deviation: line.deviation,
  compliant: line.compliant === null ? "" : line.compliant ? "yes" : "no",
});

/** One supplier's quote: check it against the source, correct it, confirm it. */
export const QuoteForm = ({
  quote,
  lines,
  locked,
  busy,
  onConfirm,
}: {
  quote: Quote;
  lines: QuotesView["lines"];
  locked: boolean;
  busy: boolean;
  onConfirm: (quote: Quote) => void;
}) => {
  const [open, setOpen] = useState(quote.status === "DRAFT");
  const [terms, setTerms] = useState({
    currency: quote.currency,
    validUntil: quote.validUntil ?? "",
    freight: show(quote.freight),
    taxes: show(quote.taxes),
    deliveryTerms: quote.deliveryTerms,
    paymentTerms: quote.paymentTerms,
    exclusions: quote.exclusions,
  });
  const [drafts, setDrafts] = useState(() => quote.lines.map(draftOf));
  const [error, setError] = useState("");

  const change = (index: number, key: keyof LineDraft, value: string) =>
    setDrafts((current) => current.map((row, at) => (at === index ? { ...row, [key]: value } : row)));

  const confirm = () => {
    try {
      setError("");
      onConfirm({
        ...quote,
        ...terms,
        validUntil: terms.validUntil || null,
        freight: read(terms.freight),
        taxes: read(terms.taxes),
        lines: quote.lines.map((line, index) => {
          const draft = drafts[index]!;
          return {
            ...line,
            unit: draft.unit,
            deviation: draft.deviation,
            unitPrice: read(draft.unitPrice),
            quantity: read(draft.quantity),
            leadTimeDays: read(draft.leadTimeDays),
            compliant: draft.compliant === "" ? null : draft.compliant === "yes",
          };
        }),
      });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const term = (key: keyof typeof terms, label: string, type = "text") => (
    <Field id={`${key}-${quote.id}`} label={label}>
      <Input
        id={`${key}-${quote.id}`}
        type={type}
        value={terms[key]}
        disabled={locked}
        placeholder="Not stated"
        onChange={(event) => setTerms({ ...terms, [key]: event.target.value })}
      />
    </Field>
  );
  const cell = (index: number, key: keyof LineDraft, label: string, width: string) => (
    <Input
      aria-label={`${label}, line ${index + 1}`}
      className={cn("h-9", width, key === "unitPrice" && !drafts[index]![key] && "border-destructive")}
      value={drafts[index]![key]}
      disabled={locked}
      placeholder={key === "unitPrice" ? "Missing" : ""}
      onChange={(event) => change(index, key, event.target.value)}
    />
  );

  return (
    <article className="rounded-lg border bg-card text-sm" aria-label={`Quote of ${quote.supplierName}`}>
      <button
        type="button"
        className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="font-medium">{quote.supplierName}</span>
        <StateBadge state={quote.status === "CONFIRMED" ? "APPROVED" : "PENDING"}>
          {quote.status === "CONFIRMED" ? "Confirmed" : "To check"}
        </StateBadge>
        <span className="text-xs text-muted-foreground">
          {quote.sourceName}
          {quote.revisions > 1 ? ` · Revision ${quote.revision}, replaces earlier ones` : ""}
        </span>
        <span className="ml-auto text-xs text-primary">{open ? "Hide" : "Open"}</span>
      </button>
      {open ? (
        <div className="space-y-4 border-t px-4 py-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem]">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  {["Item", "Unit price", "Quantity", "Unit", "Lead time (days)", "Meets specification?", "Deviation"].map((label) => (
                    <th key={label} className="px-1 py-1.5 font-medium">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {quote.lines.map((line, index) => {
                  const asked = lines.find((row) => row.id === line.lineItemId);
                  return (
                    <tr key={line.lineItemId} className="border-t align-top">
                      <td className="max-w-72 px-1 py-2">
                        <p>{asked?.item} · {asked?.description}</p>
                        <p className="text-xs text-muted-foreground">Asked: {asked?.quantity} {asked?.unit}</p>
                        {line.sourceText ? (
                          <p className="text-xs text-muted-foreground">Read from: “{line.sourceText}”</p>
                        ) : null}
                      </td>
                      <td className="px-1 py-2">{cell(index, "unitPrice", "Unit price", "w-28")}</td>
                      <td className="px-1 py-2">{cell(index, "quantity", "Quantity", "w-20")}</td>
                      <td className="px-1 py-2">{cell(index, "unit", "Unit", "w-20")}</td>
                      <td className="px-1 py-2">{cell(index, "leadTimeDays", "Lead time", "w-20")}</td>
                      <td className="px-1 py-2">
                        <select
                          className="h-9 rounded-md border border-input bg-background px-2"
                          aria-label={`Meets specification, line ${index + 1}`}
                          value={drafts[index]!.compliant}
                          disabled={locked}
                          onChange={(event) => change(index, "compliant", event.target.value)}
                        >
                          <option value="">Not checked</option>
                          <option value="yes">Yes</option>
                          <option value="no">No</option>
                        </select>
                      </td>
                      <td className="px-1 py-2">{cell(index, "deviation", "Deviation", "w-48")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {term("currency", "Currency")}
            {term("freight", "Freight, whole quote")}
            {term("taxes", "Duties and taxes, whole quote")}
            {term("validUntil", "Valid until", "date")}
            {term("deliveryTerms", "Delivery terms")}
            {term("paymentTerms", "Payment terms")}
            {term("exclusions", "Exclusions")}
          </div>
          {error ? <p className="text-destructive" role="alert">{error}</p> : null}
          {locked ? null : (
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" size="sm" disabled={busy} onClick={confirm}>
                {quote.status === "CONFIRMED" ? "Save changes" : "Confirm quote"}
              </Button>
              <span className="text-xs text-muted-foreground">Leave a value empty when the supplier did not give it.</span>
            </div>
          )}
        </div>
      ) : null}
    </article>
  );
};
