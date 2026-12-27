import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, X } from "lucide-react";
import { RfqHistoryExpand } from "@/components/rfq/RfqHistoryExpand";
import { Button } from "@/components/ui/button";
import { rfqDetailPath } from "@/constants/paths";
import { RFQ_QUEUE_VIEWS } from "@/constants/rfq";
import { cn } from "@/lib/utils";
import type { Rfq } from "@/types/rfq";

type RfqActivityDrawerProps = {
  rfq: Rfq | null;
  onClose: () => void;
};

export const RfqActivityDrawer = ({ rfq, onClose }: RfqActivityDrawerProps) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!rfq) {
      setVisible(false);
      return;
    }
    const frame = requestAnimationFrame(() => setVisible(true));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [rfq, onClose]);

  if (!rfq) return null;

  const subtitle = [rfq.customerRfqNumber && `RFQ No. ${rfq.customerRfqNumber}`, rfq.customer]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label="Close activity"
        onClick={onClose}
        className={cn(
          "absolute inset-0 bg-black/30 backdrop-blur-[1px] transition-opacity duration-300",
          visible ? "opacity-100" : "opacity-0",
        )}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="rfq-activity-title"
        className={cn(
          "absolute inset-y-0 right-0 flex w-full max-w-2xl flex-col border-l border-border bg-background shadow-2xl transition-transform duration-300 ease-out",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="min-w-0">
            <h2
              id="rfq-activity-title"
              className="text-lg font-semibold tracking-tight text-foreground"
            >
              {rfq.internalId}
            </h2>
            {subtitle ? (
              <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button asChild size="sm" variant="outline">
              <Link
                to={rfqDetailPath(rfq.id)}
                state={{ from: RFQ_QUEUE_VIEWS.HISTORY }}
              >
                <ExternalLink className="size-3.5" />
                Open RFQ
              </Link>
            </Button>
            <button
              type="button"
              aria-label="Close activity"
              onClick={onClose}
              className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-auto">
          <RfqHistoryExpand rfqId={rfq.id} fill />
        </div>
      </aside>
    </div>
  );
};
