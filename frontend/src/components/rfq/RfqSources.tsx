import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/rfq/RfqPrimitives";
import type { RfqSourceSnapshot } from "@/types/rfq";

/** The emails this RFQ came from, kept unchanged. */
export const RfqSources = ({
  sources,
  onDownload,
}: {
  sources: RfqSourceSnapshot[];
  onDownload: (source: RfqSourceSnapshot) => void;
}) => {
  const emails = sources.filter((source) => source.source === "EMAIL");
  if (!emails.length) return null;
  return (
    <div className="px-1">
      <SectionHeading>Source emails</SectionHeading>
      <ul className="divide-y rounded-lg border text-sm">
        {emails.map((email) => {
          const skipped = email.attachments.filter((file) => !file.saved);
          return (
            <li key={email.id} className="flex flex-wrap items-start justify-between gap-3 px-3 py-2">
              <div className="min-w-0 space-y-0.5">
                <p className="flex items-center gap-2 font-medium">
                  <Mail className="size-4 shrink-0 text-muted-foreground" />
                  <span className="break-words">{email.subject || "No subject"}</span>
                </p>
                <p className="text-muted-foreground">
                  {email.fromAddress}
                  {email.receivedAt ? `, ${new Date(email.receivedAt).toLocaleString()}` : ""}
                </p>
                {email.relation === "FOLLOW_UP" ? (
                  <p className="text-amber-800 dark:text-amber-200">
                    Later email for the same RFQ. Its attachments are listed below and are not read until you choose Extract.
                  </p>
                ) : null}
                {skipped.map((file) => (
                  <p key={file.name} className="text-muted-foreground">
                    Not saved: {file.name}. {file.note}
                  </p>
                ))}
              </div>
              {email.hasRawFile ? (
                <Button type="button" size="sm" variant="outline" onClick={() => onDownload(email)}>
                  Download email
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
};
