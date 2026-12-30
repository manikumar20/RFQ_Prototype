import { type FormEvent, useState } from "react";
import { Field } from "@/components/feedback/PageStatus";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { EnquiryTerms } from "@/types/approvals";

/** ISO time as the value of a datetime-local input, in this browser's zone. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

type EnquiryTermsDialogProps = {
  title: string;
  deadline: string | null;
  terms: EnquiryTerms;
  /** Something already approved or submitted will need approval again. */
  needsNewApproval: boolean;
  busy: boolean;
  onSave: (deadline: string | null, terms: EnquiryTerms) => void;
  onClose: () => void;
};

export const EnquiryTermsDialog = ({
  title,
  deadline,
  terms,
  needsNewApproval,
  busy,
  onSave,
  onClose,
}: EnquiryTermsDialogProps) => {
  const [local, setLocal] = useState(toLocalInput(deadline));
  const [draft, setDraft] = useState(terms);
  const set = (patch: Partial<EnquiryTerms>) => setDraft((current) => ({ ...current, ...patch }));
  const save = (event: FormEvent) => {
    event.preventDefault();
    onSave(local ? new Date(local).toISOString() : null, draft);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close" onClick={onClose} />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-title"
        className="relative z-10 max-h-full w-full max-w-lg space-y-4 overflow-auto rounded-xl border bg-card p-5 shadow-lg"
        onSubmit={save}
      >
        <h2 id="terms-title" className="text-lg font-semibold">
          {title}
        </h2>
        {needsNewApproval ? (
          <p className="text-sm text-amber-800 dark:text-amber-200">
            This makes a new version. Its earlier approval ends, and the new version goes to the
            approver.
          </p>
        ) : null}
        <Field id="terms-deadline" label="Quote deadline (your time zone)" required>
          <Input id="terms-deadline" type="datetime-local" required value={local} onChange={(event) => setLocal(event.target.value)} />
        </Field>
        <Field id="terms-delivery" label="Delivery terms">
          <Input id="terms-delivery" maxLength={500} placeholder="For example DAP Ruwais" value={draft.deliveryTerms} onChange={(event) => set({ deliveryTerms: event.target.value })} />
        </Field>
        <Field id="terms-payment" label="Payment terms">
          <Input id="terms-payment" maxLength={500} placeholder="For example 30 days after delivery" value={draft.paymentTerms} onChange={(event) => set({ paymentTerms: event.target.value })} />
        </Field>
        <Field id="terms-validity" label="Quote must stay valid for (days)">
          <Input
            id="terms-validity"
            type="number"
            min="1"
            max="3650"
            value={draft.quoteValidityDays ?? ""}
            onChange={(event) =>
              set({ quoteValidityDays: event.target.value ? Number(event.target.value) : null })
            }
          />
        </Field>
        <Field id="terms-notes" label="Notes to the supplier">
          <Textarea id="terms-notes" value={draft.notes} onChange={(event) => set({ notes: event.target.value })} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </div>
  );
};
