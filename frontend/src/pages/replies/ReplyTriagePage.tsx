import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { APPROVALS_CHANGED } from "@/components/approvals/ApprovalActions";
import { PageStatus } from "@/components/feedback/PageStatus";
import { ReplyFiles } from "@/components/rfq/ReplyFiles";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ReasonForm } from "@/components/ui/reason-form";
import { errorMessage } from "@/lib/approvals";
import { toDateTimeDisplay } from "@/lib/dates";
import { dismissReply, linkReply, listTriage } from "@/services/replyService";
import type { TriageItem } from "@/types/approvals";

const TriageCard = ({ item, onDone }: { item: TriageItem; onDone: () => void }) => {
  const suggested = item.enquiries.filter((enquiry) => enquiry.suggested);
  // One likely enquiry is offered; several are a choice for the user.
  const [enquiryId, setEnquiryId] = useState(
    suggested.length === 1 ? String(suggested[0]!.enquiryId) : "",
  );
  const [dismissing, setDismissing] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>, message: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(message);
    } catch (error) {
      toast.error(errorMessage(error, "Unable to save."));
    } finally {
      setBusy(false);
      window.dispatchEvent(new Event(APPROVALS_CHANGED));
      onDone();
    }
  };

  return (
    <article className="space-y-2 rounded-lg border bg-card px-4 py-3 text-sm" aria-label={item.subject}>
      <h3 className="font-medium">{item.subject || "No subject"}</h3>
      <p className="text-xs text-muted-foreground">
        From {item.fromEmail}
        {item.receivedAt ? `, ${toDateTimeDisplay(item.receivedAt)}` : ""}. Mailbox of{" "}
        {item.mailboxName}.
      </p>
      <p className="text-amber-800 dark:text-amber-200">{item.reason}</p>
      <p className="line-clamp-6 whitespace-pre-wrap">{item.bodyText || "No message text."}</p>
      <ReplyFiles files={item.attachments} />
      {dismissing ? (
        <ReasonForm
          label="Why is this not a supplier reply?"
          submitLabel="Dismiss"
          busy={busy}
          onSubmit={(reason) => void run(() => dismissReply(item.id, reason), "Dismissed.")}
          onCancel={() => setDismissing(false)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-3"
            aria-label="Enquiry it answers"
            value={enquiryId}
            onChange={(event) => setEnquiryId(event.target.value)}
          >
            <option value="">Choose the enquiry it answers</option>
            {item.enquiries.map((enquiry) => (
              <option key={enquiry.enquiryId} value={enquiry.enquiryId}>
                {enquiry.internalId} · {enquiry.supplierName} ({enquiry.toEmail})
                {enquiry.suggested ? ", likely" : ""}
              </option>
            ))}
          </select>
          <Button
            type="button"
            size="sm"
            disabled={busy || !enquiryId}
            onClick={() => void run(() => linkReply(item.id, Number(enquiryId)), "Linked to the enquiry.")}
          >
            Link
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setDismissing(true)}>
            Not a reply
          </Button>
        </div>
      )}
    </article>
  );
};

export const ReplyTriagePage = () => {
  const [items, setItems] = useState<TriageItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setItems((await listTriage()).items);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Unable to load the replies."));
    }
  }, []);
  useEffect(() => void load(), [load]);
  return (
    <Card className="min-h-0 flex-1 overflow-auto">
      <CardContent className="space-y-3 p-3">
        <PageStatus
          loading={!items && !error}
          error={error}
          empty={items?.length === 0 ? "Every reply is linked to its enquiry." : null}
        />
        {items?.map((item) => (
          <TriageCard key={item.id} item={item} onDone={() => void load()} />
        ))}
      </CardContent>
    </Card>
  );
};
