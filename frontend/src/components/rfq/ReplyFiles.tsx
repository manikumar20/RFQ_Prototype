import { Paperclip } from "lucide-react";
import { toast } from "sonner";
import { downloadReplyFile } from "@/services/replyService";
import type { ReplyAttachment } from "@/types/approvals";

export const ReplyFiles = ({ files }: { files: ReplyAttachment[] }) =>
  files.length ? (
    <ul className="mt-2 space-y-1 text-sm">
      {files.map((file) => (
        <li key={file.id} className="flex flex-wrap items-center gap-1">
          <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
          {file.saved ? (
            <button
              type="button"
              className="text-left text-primary underline-offset-4 hover:underline"
              onClick={() =>
                void downloadReplyFile(file).catch(() => toast.error("Unable to download the file."))
              }
            >
              {file.fileName}
            </button>
          ) : (
            <span>
              {file.fileName} <span className="text-destructive">not saved: {file.note}</span>
            </span>
          )}
          {file.version > 1 ? (
            <span className="text-xs text-muted-foreground">version {file.version}</span>
          ) : null}
        </li>
      ))}
    </ul>
  ) : null;
