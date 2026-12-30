import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { EnquiryTermsDialog } from "@/components/rfq/EnquiryTermsDialog";
import { Button } from "@/components/ui/button";
import { DELIVERY_OPEN } from "@/constants/approvals";
import { errorMessage } from "@/lib/approvals";
import { createSupplierEnquiries, sendSupplierEnquiries } from "@/services/rfqService";
import { setEnquiryTerms, submitEnquiries } from "@/services/sourcingService";
import type { EnquiryState, EnquiryTerms, SourcingView } from "@/types/approvals";

const EMPTY_TERMS: EnquiryTerms = {
  deliveryTerms: "",
  paymentTerms: "",
  quoteValidityDays: null,
  notes: "",
};

export const isOnItsWay = (enquiry: EnquiryState) =>
  Boolean(enquiry.delivery && DELIVERY_OPEN.includes(enquiry.delivery.status));

const hasDeadline = ({ current }: EnquiryState) =>
  Boolean(current.deadline && Date.parse(current.deadline) > Date.now());

type EnquiryStepsProps = {
  rfqId: string;
  sourcing: SourcingView;
  unsaved: boolean;
  /** Enquiries whose terms are open for editing; null when none. */
  editing: number[] | null;
  onEdit: (enquiryIds: number[] | null) => void;
  onChanged: () => Promise<void>;
};

/** Prepare, set terms, submit for approval, send: in this order. */
export const EnquirySteps = ({
  rfqId,
  sourcing,
  unsaved,
  editing,
  onEdit,
  onChanged,
}: EnquiryStepsProps) => {
  const [busy, setBusy] = useState("");
  const { enquiries, shortlist } = sourcing;
  const idsOf = (rows: EnquiryState[]) => rows.map((row) => row.enquiryId);
  const unsent = enquiries.filter((row) => row.current.status !== "SENT" && !isOnItsWay(row));
  const drafts = enquiries.filter((row) => row.current.status === "DRAFT");
  const toSubmit = drafts.filter(hasDeadline);
  const toSend = enquiries.filter((row) => row.current.status === "APPROVED" && !isOnItsWay(row));
  const edited = enquiries.filter((row) => editing?.includes(row.enquiryId));
  const example = edited.find((row) => row.current.deadline) ?? edited[0];

  const run = async (step: string, action: () => Promise<unknown>, message: string) => {
    setBusy(step);
    try {
      await action();
      toast.success(message);
      onEdit(null);
    } catch (error) {
      toast.error(errorMessage(error, "Unable to save."));
    } finally {
      await onChanged();
      setBusy("");
    }
  };
  const stepButton = (
    step: string,
    label: string,
    enabled: boolean,
    onClick: () => void,
    main = false,
  ) => (
    <Button
      type="button"
      size="sm"
      variant={main ? "default" : "outline"}
      disabled={!enabled || Boolean(busy) || unsaved}
      onClick={onClick}
    >
      {busy === step ? <Loader2 className="animate-spin" /> : null}
      {label}
    </Button>
  );

  const hint = unsaved
    ? "Save your supplier choices first."
    : !shortlist.approved
      ? shortlist.task?.status === "PENDING"
        ? "The shortlist is waiting for approval."
        : shortlist.task?.status === "APPROVED"
          ? "The shortlist, or a supplier on it, changed after it was approved. Submit it again on the Suppliers tab."
          : "Submit the shortlist for approval on the Suppliers tab first."
      : !enquiries.length
        ? "The shortlist is approved."
        : drafts.length > toSubmit.length
          ? "Set a deadline before submitting."
          : toSubmit.length
            ? "Submit the enquiries for approval."
            : toSend.length
              ? "Approved enquiries can be sent."
              : "";

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 px-1 text-sm">
      {stepButton(
        "prepare",
        enquiries.length ? "Update from shortlist" : "Prepare enquiries",
        shortlist.approved,
        () => void run("prepare", () => createSupplierEnquiries(rfqId), "Enquiries are up to date."),
        !enquiries.length,
      )}
      {enquiries.length ? (
        <>
          {stepButton("terms", `Set deadline and terms (${unsent.length})`, unsent.length > 0, () =>
            onEdit(idsOf(unsent)),
          )}
          {stepButton(
            "submit",
            `Submit for approval (${toSubmit.length})`,
            toSubmit.length > 0 && shortlist.approved,
            () =>
              void run("submit", () => submitEnquiries(rfqId, idsOf(toSubmit)), "Sent to the approver."),
            toSubmit.length > 0,
          )}
          {stepButton(
            "send",
            `Send (${toSend.length})`,
            toSend.length > 0 && shortlist.approved,
            () =>
              void run("send", () => sendSupplierEnquiries(rfqId, idsOf(toSend)), "The emails are being sent."),
            toSend.length > 0,
          )}
        </>
      ) : null}
      <span className="text-muted-foreground">{hint}</span>
      {editing && example ? (
        <EnquiryTermsDialog
          title={`Deadline and terms for ${edited.length} ${edited.length === 1 ? "enquiry" : "enquiries"}`}
          deadline={example.current.deadline}
          terms={example.current.terms ?? EMPTY_TERMS}
          needsNewApproval={edited.some((row) => row.current.status !== "DRAFT")}
          busy={busy === "terms"}
          onSave={(deadline, terms) =>
            void run(
              "terms",
              () => setEnquiryTerms(rfqId, { enquiryIds: idsOf(edited), deadline, terms }),
              "Deadline and terms saved.",
            )
          }
          onClose={() => onEdit(null)}
        />
      ) : null}
    </div>
  );
};
