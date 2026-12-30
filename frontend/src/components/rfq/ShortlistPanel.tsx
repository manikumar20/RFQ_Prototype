import { AlertTriangle, Loader2 } from "lucide-react";
import { ApprovalCard } from "@/components/approvals/ApprovalCard";
import { Button } from "@/components/ui/button";
import type { SourcingView } from "@/types/approvals";

/** Escalations and the approval of the supplier shortlist. */
export const ShortlistPanel = ({
  sourcing,
  unsaved,
  busy,
  finished,
  onSubmit,
  onChanged,
}: {
  sourcing: SourcingView;
  /** Ticks that are not saved are not part of the shortlist yet. */
  unsaved: boolean;
  busy: boolean;
  finished: boolean;
  onSubmit: () => void;
  onChanged: () => void;
}) => {
  const { shortlist, escalations } = sourcing;
  const outdated = !shortlist.approved && shortlist.task?.status === "APPROVED";
  return (
    <div className="mb-3 space-y-2">
      {escalations.length ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm" role="status">
          <p className="flex items-center gap-2 font-medium text-destructive">
            <AlertTriangle className="size-4 shrink-0" />
            {escalations.length} {escalations.length === 1 ? "line has" : "lines have"} no supplier that
            may be used
          </p>
          <ul className="mt-1 list-disc pl-6">
            {escalations.map((row) => (
              <li key={row.lineItemId}>{row.note}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {shortlist.task ? <ApprovalCard task={shortlist.task} onDecided={onChanged} /> : null}
      {!finished && !shortlist.approved && shortlist.task?.status !== "PENDING" ? (
        <div className="flex flex-wrap items-center gap-2 px-1 text-sm">
          <Button
            type="button"
            size="sm"
            disabled={busy || unsaved || !shortlist.canSubmit}
            onClick={onSubmit}
          >
            {busy ? <Loader2 className="animate-spin" /> : null}
            Submit shortlist for approval
          </Button>
          <span className="text-muted-foreground">
            {unsaved
              ? "Save your supplier choices first."
              : outdated
                ? "The shortlist, or a supplier on it, changed after this approval. It needs a new one."
                : shortlist.canSubmit
                ? "Enquiries can be prepared once the shortlist is approved."
                : "Tick at least one supplier first."}
          </span>
        </div>
      ) : null}
    </div>
  );
};
