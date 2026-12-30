import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type ReasonFormProps = {
  label: string;
  submitLabel: string;
  busy: boolean;
  destructive?: boolean;
  onSubmit: (reason: string) => void;
  onCancel: () => void;
};

/** A reason that has to be given before an action is done. */
export const ReasonForm = ({
  label,
  submitLabel,
  busy,
  destructive = false,
  onSubmit,
  onCancel,
}: ReasonFormProps) => {
  const [reason, setReason] = useState("");
  return (
    <form
      className="w-full max-w-xl space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim()) onSubmit(reason.trim());
      }}
    >
      <Textarea
        autoFocus
        className="min-h-16"
        aria-label={label}
        placeholder={label}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <div className="flex gap-2">
        <Button
          type="submit"
          size="sm"
          variant={destructive ? "destructive" : "default"}
          disabled={busy || !reason.trim()}
        >
          {submitLabel}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
};
