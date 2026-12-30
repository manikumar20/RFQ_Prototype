import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { APPROVALS_CHANGED } from "@/components/approvals/ApprovalActions";
import { ApprovalCard } from "@/components/approvals/ApprovalCard";
import { PageStatus } from "@/components/feedback/PageStatus";
import { BidComparison } from "@/components/rfq/BidComparison";
import { QuoteForm } from "@/components/rfq/QuoteForm";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/approvals";
import { addQuote, confirmQuote, downloadAudit, downloadEvidencePack, getQuotes, submitAward } from "@/services/quoteService";
import type { AwardPayload, QuotesView } from "@/types/quotes";

const POLL_MS = 10_000;

/** Quotes, their comparison and the award of one RFQ. */
export const QuotesTab = ({
  rfqId,
  name,
  finished,
  onChanged,
}: {
  rfqId: string;
  name: string;
  finished: boolean;
  /** The RFQ's status may be different now. */
  onChanged: () => void;
}) => {
  const [view, setView] = useState<QuotesView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setView(await getQuotes(rfqId));
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Unable to load the quotes."));
    }
  }, [rfqId]);
  useEffect(() => void load(), [load]);

  // Replies arrive by themselves while suppliers are still to answer.
  const waiting = Boolean(view?.waiting.length) && !finished;
  useEffect(() => {
    if (!waiting) return;
    const poll = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(poll);
  }, [waiting, load]);

  const run = async (action: () => Promise<QuotesView>, message: string) => {
    setBusy(true);
    try {
      setView(await action());
      toast.success(message);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err, "Unable to save."));
    } finally {
      setBusy(false);
      window.dispatchEvent(new Event(APPROVALS_CHANGED));
    }
  };
  const download = (action: () => Promise<void>) =>
    void action().catch(() => toast.error("Unable to download the file."));

  if (!view) return <PageStatus loading={!error} error={error} />;
  const awardPending = view.award?.status === "PENDING";
  const locked = finished || awardPending;
  const awarded =
    awardPending || view.award?.status === "APPROVED"
      ? Object.fromEntries(
          (view.award!.payload as unknown as AwardPayload).allocations.map((row) => [row.lineItemId, row.supplierId]),
        )
      : undefined;
  const toCheck = view.quotes.filter((quote) => quote.status === "DRAFT").length;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p className="text-muted-foreground">
          {!view.quotes.length
            ? "Quotes appear here when suppliers reply."
            : toCheck
              ? `Check ${toCheck} ${toCheck === 1 ? "quote" : "quotes"} against the source and confirm. Only confirmed quotes are compared.`
              : "Every quote received is confirmed."}
        </p>
        <div className="ml-auto flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => download(() => downloadAudit(rfqId, name))}>
            Audit trail (CSV)
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => download(() => downloadEvidencePack(rfqId, name))}>
            Evidence pack (ZIP)
          </Button>
        </div>
      </div>

      {view.award ? (
        <ApprovalCard
          task={view.award}
          onDecided={() => {
            void load();
            onChanged();
          }}
        />
      ) : null}

      {view.quotes.length ? (
        <section className="space-y-2" aria-label="Quotes">
          <h2 className="text-base font-semibold">Quotes</h2>
          {view.quotes.map((quote) => (
            <QuoteForm
              key={`${quote.id}-${quote.status}`}
              quote={quote}
              lines={view.lines}
              locked={locked}
              busy={busy}
              onConfirm={(next) => void run(() => confirmQuote(rfqId, next), "Quote confirmed.")}
            />
          ))}
        </section>
      ) : null}

      {view.waiting.length && !finished ? (
        <ul className="space-y-1 text-sm">
          {view.waiting.map((row) => (
            <li key={row.enquiryId} className="flex flex-wrap items-center gap-2">
              {row.supplierName}: no quote yet.
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void run(() => addQuote(rfqId, row.enquiryId), "Empty quote added.")}
              >
                Type a quote
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {view.comparison ? (
        <BidComparison
          rfqId={rfqId}
          comparison={view.comparison}
          awarded={awarded}
          locked={locked}
          busy={busy}
          onSubmit={(allocations) => void run(() => submitAward(rfqId, allocations), "Award sent to the approver.")}
        />
      ) : null}
    </div>
  );
};
