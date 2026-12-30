import { useState } from "react";
import { ApprovalActions } from "@/components/approvals/ApprovalActions";
import { Button } from "@/components/ui/button";
import { ReasonForm } from "@/components/ui/reason-form";
import { StateBadge } from "@/components/ui/state-badge";
import {
  APPROVAL_STATUS_LABELS,
  ELIGIBILITY_LABELS,
  SCORE_COMPONENT_LABELS,
} from "@/constants/approvals";
import type { ApprovalTask, SourcingView, SupplierEligibility } from "@/types/approvals";

export const supplierCheckOf = (
  sourcing: SourcingView | null,
  lineItemId: number | null,
  supplierId: number,
) => {
  const check = sourcing?.eligibility.find(
    (row) => row.lineItemId === lineItemId && row.supplierId === supplierId,
  );
  const exception = sourcing?.exceptions.find(
    ({ payload }) =>
      payload.kind === "SUPPLIER" &&
      payload.lineItemId === lineItemId &&
      payload.supplierId === supplierId,
  );
  return {
    check,
    exception,
    /** Cannot be ticked: blocked, and nobody allowed it. */
    barred: check?.result === "BLOCKED" && exception?.status !== "APPROVED",
  };
};

/** Whether one supplier may get one line, why, and how it scores. */
export const SupplierCheck = ({
  supplierName,
  check,
  exception,
  editable,
  busy,
  onRequestException,
  onChanged,
}: {
  supplierName: string;
  check: SupplierEligibility;
  exception?: ApprovalTask;
  editable: boolean;
  busy: boolean;
  onRequestException: (reason: string) => Promise<boolean>;
  onChanged: () => void;
}) => {
  const [asking, setAsking] = useState(false);
  const components = Object.entries(check.components) as [
    keyof typeof SCORE_COMPONENT_LABELS,
    number | null,
  ][];
  const blocked = check.result === "BLOCKED";
  const waiting = exception?.status === "PENDING";
  return (
    <div className="space-y-1 px-3 pb-2 pl-10 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <StateBadge state={check.result}>{ELIGIBILITY_LABELS[check.result]}</StateBadge>
        <span className={blocked ? "text-destructive" : "text-muted-foreground"}>
          {check.reasons.map((reason) => reason.message).join(" ")}
        </span>
      </div>
      <p className="text-muted-foreground">
        Score {check.score === null ? "not known" : `${Math.round(check.score)} of 100`}:{" "}
        {components
          .map(
            ([key, value]) =>
              `${SCORE_COMPONENT_LABELS[key]} ${value === null ? "no data" : `${Math.round(value * 100)}%`}`,
          )
          .join(" · ")}
      </p>
      {blocked && exception ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>
            Exception: {APPROVAL_STATUS_LABELS[exception.status].toLowerCase()}
            {exception.reason ? `. ${exception.reason}` : ""}
          </span>
          <ApprovalActions task={exception} onDecided={onChanged} />
        </div>
      ) : null}
      {blocked && editable && !waiting && exception?.status !== "APPROVED" ? (
        asking ? (
          <ReasonForm
            label={`Why should ${supplierName} be allowed?`}
            submitLabel="Request exception"
            busy={busy}
            onSubmit={(reason) =>
              void onRequestException(reason).then((saved) => saved && setAsking(false))
            }
            onCancel={() => setAsking(false)}
          />
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={() => setAsking(true)}>
            Request exception
          </Button>
        )
      ) : null}
    </div>
  );
};
