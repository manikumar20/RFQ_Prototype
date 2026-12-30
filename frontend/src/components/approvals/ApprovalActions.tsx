import { useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/auth/useAuth";
import { Button } from "@/components/ui/button";
import { ReasonForm } from "@/components/ui/reason-form";
import { errorMessage, mayDecide } from "@/lib/approvals";
import { decideApproval } from "@/services/approvalService";
import type { ApprovalTask } from "@/types/approvals";

/** Told to the menu, so its number is right without waiting for the next check. */
export const APPROVALS_CHANGED = "approvals-changed";

/** Approve and Reject; shows nothing to people who may not decide. */
export const ApprovalActions = ({
  task,
  onDecided,
}: {
  task: ApprovalTask;
  onDecided: () => void;
}) => {
  const { user } = useAuth();
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!mayDecide(task, user)) return null;

  const decide = async (decision: "APPROVED" | "REJECTED", reason = "") => {
    setBusy(true);
    try {
      await decideApproval(task.id, decision, reason);
      toast.success(decision === "APPROVED" ? "Approved." : "Rejected.");
      setRejecting(false);
    } catch (error) {
      toast.error(errorMessage(error, "Unable to save the decision."));
    } finally {
      setBusy(false);
      window.dispatchEvent(new Event(APPROVALS_CHANGED));
      // Also after a refusal: the request may have been cancelled.
      onDecided();
    }
  };

  if (rejecting) {
    return (
      <ReasonForm
        label="Reason for rejecting"
        submitLabel="Reject"
        destructive
        busy={busy}
        onSubmit={(reason) => void decide("REJECTED", reason)}
        onCancel={() => setRejecting(false)}
      />
    );
  }
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        size="sm"
        disabled={busy}
        aria-label={`Approve ${task.title}`}
        onClick={() => void decide("APPROVED")}
      >
        <Check />
        Approve
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        aria-label={`Reject ${task.title}`}
        onClick={() => setRejecting(true)}
      >
        <X />
        Reject
      </Button>
    </div>
  );
};
