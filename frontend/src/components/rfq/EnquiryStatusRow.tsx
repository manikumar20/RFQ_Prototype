import { ApprovalActions } from "@/components/approvals/ApprovalActions";
import { termsText } from "@/components/approvals/ApprovalDetails";
import { isOnItsWay } from "@/components/rfq/EnquirySteps";
import { Button } from "@/components/ui/button";
import { StateBadge } from "@/components/ui/state-badge";
import { DELIVERY_LABELS, VERSION_STATUS_LABELS } from "@/constants/approvals";
import { toDateTimeDisplay } from "@/lib/dates";
import type { EnquiryState } from "@/types/approvals";

/** Version, deadline, terms, approval and delivery of one enquiry. */
export const EnquiryStatusRow = ({
  enquiry,
  onEditTerms,
  onChanged,
}: {
  enquiry: EnquiryState;
  onEditTerms: () => void;
  onChanged: () => void;
}) => {
  const { current, delivery, task } = enquiry;
  const retrying = delivery && isOnItsWay(enquiry) && delivery.attempts > 0;
  return (
    <div className="space-y-1 border-b px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Version {current.version}</span>
        <StateBadge state={current.status}>{VERSION_STATUS_LABELS[current.status]}</StateBadge>
        {delivery ? (
          <StateBadge state={delivery.status}>{DELIVERY_LABELS[delivery.status]}</StateBadge>
        ) : null}
        <span className={current.deadline ? undefined : "text-destructive"}>
          {current.deadline ? `Quote by ${toDateTimeDisplay(current.deadline)}` : "No deadline set"}
        </span>
        {isOnItsWay(enquiry) ? null : (
          <Button type="button" size="sm" variant="ghost" onClick={onEditTerms}>
            Edit deadline and terms
          </Button>
        )}
      </div>
      {termsText(current.terms).length ? (
        <p className="text-xs text-muted-foreground">{termsText(current.terms).join(" · ")}</p>
      ) : null}
      {delivery?.lastError ? (
        <p className="text-xs text-destructive">
          {delivery.lastError}
          {retrying
            ? ` Try ${delivery.attempts} of ${delivery.maxAttempts}. Next check ${toDateTimeDisplay(delivery.nextAttemptAt)}.`
            : ""}
        </p>
      ) : null}
      {task?.status === "REJECTED" && current.status === "DRAFT" ? (
        <p className="text-xs text-destructive">
          Rejected by {task.decidedByName}: {task.reason}
        </p>
      ) : null}
      {task ? <ApprovalActions task={task} onDecided={onChanged} /> : null}
    </div>
  );
};
