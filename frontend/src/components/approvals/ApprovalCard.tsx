import { useState } from "react";
import { Link } from "react-router-dom";
import { ApprovalActions } from "@/components/approvals/ApprovalActions";
import { ApprovalDetails } from "@/components/approvals/ApprovalDetails";
import { Button } from "@/components/ui/button";
import { StateBadge } from "@/components/ui/state-badge";
import { APPROVAL_SCOPE_LABELS, APPROVAL_STATUS_LABELS } from "@/constants/approvals";
import { rfqDetailPath } from "@/constants/paths";
import { approverLabel } from "@/lib/approvals";
import { toDateTimeDisplay } from "@/lib/dates";
import type { ApprovalTask } from "@/types/approvals";

export const ApprovalCard = ({
  task,
  linkToRfq = false,
  onDecided,
}: {
  task: ApprovalTask;
  linkToRfq?: boolean;
  onDecided: () => void;
}) => {
  const [open, setOpen] = useState(false);
  const pending = task.status === "PENDING";
  const overdue = pending && Date.parse(task.dueAt) < Date.now();
  return (
    <article className="space-y-2 rounded-lg border bg-card px-4 py-3 text-sm" aria-label={task.title}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">{APPROVAL_SCOPE_LABELS[task.scope]}</span>
        <h3 className="min-w-0 flex-1 font-medium">{task.title}</h3>
        <StateBadge state={task.status}>{APPROVAL_STATUS_LABELS[task.status]}</StateBadge>
      </div>
      <p className="text-xs text-muted-foreground">
        Asked by {task.requestedByName} on {toDateTimeDisplay(task.createdAt)}.{" "}
        {pending ? (
          <>
            Approver: {approverLabel(task)}.{" "}
            <span className={overdue ? "font-medium text-destructive" : undefined}>
              {overdue ? "Overdue since" : "Due"} {toDateTimeDisplay(task.dueAt)}.
            </span>
          </>
        ) : task.decidedByName ? (
          `Decided by ${task.decidedByName} on ${toDateTimeDisplay(task.decidedAt)}.`
        ) : null}
      </p>
      {task.reason ? <p>{task.reason}</p> : null}
      {open ? <ApprovalDetails task={task} /> : null}
      <div className="flex flex-wrap items-start gap-2">
        <ApprovalActions task={task} onDecided={onDecided} />
        <Button type="button" size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide details" : "Show details"}
        </Button>
        {linkToRfq ? (
          <Button asChild size="sm" variant="ghost">
            <Link to={rfqDetailPath(task.rfqId)}>Open {task.rfqInternalId}</Link>
          </Button>
        ) : null}
      </div>
    </article>
  );
};
