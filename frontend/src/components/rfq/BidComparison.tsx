import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/approvals";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { explainRanking } from "@/services/quoteService";
import type { Allocation, Comparison } from "@/types/quotes";

/** Offers side by side per line, and the choice of a winner for each. */
export const BidComparison = ({
  rfqId,
  comparison,
  awarded,
  locked,
  busy,
  onSubmit,
}: {
  rfqId: string;
  comparison: Comparison;
  /** Line id to supplier id, once an award was submitted. */
  awarded?: Record<number, number>;
  locked: boolean;
  busy: boolean;
  onSubmit: (allocations: Allocation[]) => void;
}) => {
  const { baseCurrency, weights, lines, suppliers } = comparison;
  // Only what the buyer changed; every other line goes to its best offer.
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [explanation, setExplanation] = useState("");
  const [explaining, setExplaining] = useState(false);

  const choices = lines.flatMap((line) => {
    const offers = line.offers.filter((offer) => offer.rank);
    const chosen = locked ? awarded?.[line.id] : picked[line.id];
    const offer = offers.find((row) => row.supplierId === chosen) ?? (locked ? undefined : offers[0]);
    return offer ? [{ line, offer, reason: offer.rank === 1 ? "" : (reasons[line.id] ?? "") }] : [];
  });
  const reasonMissing = choices.some(({ offer, reason }) => offer.rank !== 1 && !reason.trim());
  const total = choices.reduce((sum, { offer }) => sum + (offer.landedCost ?? 0), 0);

  const explain = async () => {
    setExplaining(true);
    try {
      setExplanation((await explainRanking(rfqId)).text || "No explanation is available.");
    } catch (error) {
      toast.error(errorMessage(error, "Unable to explain the ranking."));
    } finally {
      setExplaining(false);
    }
  };

  return (
    <section className="space-y-3 text-sm" aria-label="Bid comparison">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">Bid comparison</h2>
        <span className="text-xs text-muted-foreground">
          Costs in {baseCurrency}. Score: up to {weights.landedCost} points for landed cost, {weights.leadTime} for lead time.
        </span>
        <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={explaining} onClick={() => void explain()}>
          Explain ranking
        </Button>
      </div>
      {explanation ? (
        <div className="rounded-md border bg-muted/40 px-3 py-2">
          <p className="whitespace-pre-wrap">{explanation}</p>
          <p className="mt-1 text-xs text-muted-foreground">Written by AI from the scores below. It cannot change them.</p>
        </div>
      ) : null}

      {lines.map((line) => {
        const choice = choices.find((row) => row.line.id === line.id);
        return (
          <div key={line.id} className="rounded-lg border bg-card">
            <p className="border-b px-4 py-2 font-medium">
              {line.item} · {line.description}{" "}
              <span className="font-normal text-muted-foreground">{line.quantity} {line.unit}</span>
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[52rem]">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    {["Award", "Supplier", "Unit price", "Landed cost", "Lead time", "Specification", "Score"].map((label) => (
                      <th key={label} className="px-3 py-2 font-medium">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {line.offers.map((offer) => (
                    <tr key={offer.supplierId} className={cn("border-t align-top", offer.leftOut && "bg-muted/40 text-muted-foreground")}>
                      <td className="px-3 py-2">
                        {offer.rank ? (
                          <input
                            type="radio"
                            className="size-4 accent-primary"
                            name={`award-${line.id}`}
                            aria-label={`Award line ${line.item} to ${offer.supplierName}`}
                            checked={choice?.offer.supplierId === offer.supplierId}
                            disabled={locked}
                            onChange={() => setPicked({ ...picked, [line.id]: offer.supplierId })}
                          />
                        ) : null}
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-medium">
                          {offer.supplierName}
                          {offer.rank === 1 ? <span className="ml-2 text-xs text-green-700 dark:text-green-300">Best score</span> : null}
                        </p>
                        {offer.notes.map((note) => <p key={note} className="text-xs text-muted-foreground">{note}</p>)}
                        {offer.deviation ? <p className="text-xs">Deviation: {offer.deviation}</p> : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {offer.unitPrice === null ? <span className="text-destructive">Missing</span> : `${money(offer.unitPrice)} ${offer.currency}`}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {offer.landedCost === null ? "—" : (
                          <>
                            <p className="font-medium">{money(offer.landedCost)}</p>
                            <p className="text-xs text-muted-foreground">
                              Goods {money(offer.goods)} · Freight {money(offer.freight)} · Taxes {money(offer.taxes)}
                            </p>
                          </>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">{offer.leadTimeDays === null ? "—" : `${offer.leadTimeDays} days`}</td>
                      <td className="px-3 py-2">{offer.compliant === null ? "Not checked" : offer.compliant ? "Meets" : "Fails"}</td>
                      <td className="px-3 py-2">
                        {offer.components ? (
                          <>
                            <p className="font-semibold tabular-nums">{offer.score}</p>
                            <p className="whitespace-nowrap text-xs text-muted-foreground">
                              Cost {offer.components.landedCost} · Lead time {offer.components.leadTime}
                            </p>
                          </>
                        ) : (
                          <p className="max-w-60 text-destructive">
                            Not scored. {offer.leftOut}
                            {offer.leftOut.startsWith("Supplier blocked") ? " Ask for an exception on the Suppliers tab." : ""}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {choice && choice.offer.rank !== 1 && !locked ? (
              <div className="border-t px-4 py-3">
                <Input
                  aria-label={`Reason for line ${line.item}`}
                  placeholder={`Why ${choice.offer.supplierName} and not the best score? (required)`}
                  value={reasons[line.id] ?? ""}
                  onChange={(event) => setReasons({ ...reasons, [line.id]: event.target.value })}
                />
              </div>
            ) : null}
          </div>
        );
      })}

      <p className="text-muted-foreground">
        Whole RFQ:{" "}
        {suppliers
          .map((row) => `${row.supplierName} ${row.scoredLines ? money(row.landedTotal) : "—"} (${row.scoredLines} of ${lines.length} lines)`)
          .join(" · ")}
      </p>
      {locked || !choices.length ? null : (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            disabled={busy || reasonMissing}
            onClick={() =>
              onSubmit(choices.map(({ line, offer, reason }) => ({ lineItemId: line.id, supplierId: offer.supplierId, reason })))
            }
          >
            Submit award for approval
          </Button>
          <span>Award total: <strong className="tabular-nums">{money(total)} {baseCurrency}</strong></span>
          {choices.length < lines.length ? (
            <span className="text-destructive">{lines.length - choices.length} line(s) have no offer that can be awarded.</span>
          ) : null}
          {reasonMissing ? <span className="text-muted-foreground">Give a reason where the best score is not chosen.</span> : null}
        </div>
      )}
    </section>
  );
};
