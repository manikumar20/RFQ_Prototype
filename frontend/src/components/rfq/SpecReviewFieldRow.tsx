import { useState } from "react";
import { AlertTriangle, Check, FileText, MessageCircleQuestion, Pencil } from "lucide-react";
import { ApprovalActions } from "@/components/approvals/ApprovalActions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { APPROVAL_STATUS_LABELS } from "@/constants/approvals";
import { ITEM_SCOPE_LABELS } from "@/constants/rfq";
import { isBlocking, isReviewed, parseFieldValue, VALUE_HINTS } from "@/lib/fieldValue";
import { cn } from "@/lib/utils";
import type { EvidenceStatus, FieldEvidence, SpecReviewField } from "@/types/evidence";

const STATUS_LABELS: Record<EvidenceStatus, string> = {
  UNVERIFIED: "Unverified",
  VERIFIED: "Verified",
  CORRECTED: "Corrected",
  EXCEPTION: "Exception",
};

const STATUS_TONE: Record<EvidenceStatus, string> = {
  UNVERIFIED: "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200",
  VERIFIED: "bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-200",
  CORRECTED: "bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200",
  EXCEPTION: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200",
};

const sourceTitle = (evidence: FieldEvidence) => {
  if (evidence.origin === "SYSTEM") return "Added by the app";
  if (evidence.origin === "MANUAL") {
    const name = evidence.correctedByName || evidence.verifiedByName;
    return name ? `Entered by ${name}` : "Entered by hand";
  }
  if (evidence.origin === "UNKNOWN") return "No source recorded";
  const document = evidence.documentName
    ? `${evidence.documentName}${(evidence.documentVersion ?? 1) > 1 ? ` (version ${evidence.documentVersion})` : ""}`
    : "";
  return (
    [document, evidence.page ? `page ${evidence.page}` : "", evidence.location]
      .filter(Boolean)
      .join(", ") || "Source not found"
  );
};

const Source = ({
  evidence,
  onOpen,
}: {
  evidence: FieldEvidence | null;
  onOpen: (evidence: FieldEvidence) => void;
}) => {
  if (!evidence) return <span className="text-muted-foreground">—</span>;
  const read = evidence.origin === "AI" || evidence.origin === "RULE";
  return (
    <div className="space-y-1">
      {evidence.documentId ? (
        <button
          type="button"
          className="inline-flex items-center gap-1 text-left text-primary underline-offset-4 hover:underline"
          onClick={() => onOpen(evidence)}
        >
          <FileText className="size-3.5 shrink-0" />
          {sourceTitle(evidence)}
        </button>
      ) : (
        <span>{sourceTitle(evidence)}</span>
      )}
      {evidence.span ? (
        <p className="line-clamp-3 whitespace-pre-wrap text-xs text-muted-foreground" title={evidence.span}>
          “{evidence.span}”
        </p>
      ) : null}
      {read ? (
        <p className="text-xs text-muted-foreground">
          {evidence.confidence === null
            ? "No confidence given"
            : `Confidence ${Math.round(evidence.confidence * 100)}%`}
          {evidence.sourceCheck === "UNCHECKED"
            ? ". Scan: compare with the page yourself"
            : ""}
        </p>
      ) : null}
      {read && evidence.sourceCheck === "NOT_FOUND" ? (
        <p className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
          <AlertTriangle className="size-3.5 shrink-0" />
          Value not found in the source text
        </p>
      ) : null}
      {evidence.correctedByName && evidence.extractedValue ? (
        <p className="whitespace-pre-wrap text-xs text-muted-foreground">
          Read as “{evidence.extractedValue}”
        </p>
      ) : null}
    </div>
  );
};

type SpecReviewFieldRowProps = {
  field: SpecReviewField;
  editable: boolean;
  busy: boolean;
  onVerify: () => void;
  /** Both resolve to true when saved. */
  onCorrect: (value: unknown) => Promise<boolean>;
  onClarify: (note: string) => Promise<boolean>;
  /** Not for RFQ details, which are never mandatory. */
  onRequestException?: (reason: string) => Promise<boolean>;
  onDecided: () => void;
  onOpenSource: (evidence: FieldEvidence) => void;
};

/** Suppliers cannot quote without these, so the server never waives them. */
const NEVER_WAIVED = ["quantity", "short_description"];

type Mode = "correct" | "clarify" | "exception";

export const SpecReviewFieldRow = ({
  field,
  editable,
  busy,
  onVerify,
  onCorrect,
  onClarify,
  onRequestException,
  onDecided,
  onOpenSource,
}: SpecReviewFieldRowProps) => {
  const [mode, setMode] = useState<Mode | null>(null);
  const [text, setText] = useState("");
  const isList = Boolean(VALUE_HINTS[field.dataType]);
  const { exception } = field;
  const canAskException =
    Boolean(onRequestException) &&
    isBlocking(field) &&
    !field.value &&
    exception?.status !== "PENDING" &&
    !NEVER_WAIVED.includes(field.key);
  const open = (next: Mode) => {
    setText(next === "correct" ? (field.value ?? "") : "");
    setMode(next);
  };
  const save = async () => {
    const saved =
      mode === "correct"
        ? await onCorrect(parseFieldValue(field.dataType, text))
        : mode === "exception"
          ? await onRequestException!(text.trim())
          : await onClarify(text.trim());
    if (saved) setMode(null);
  };
  const inputLabel =
    mode === "correct"
      ? `New value for ${field.label}`
      : mode === "exception"
        ? `Reason to go on without ${field.label}`
        : `Question about ${field.label}`;

  return (
    <tr className={cn("align-top", isBlocking(field) && "bg-amber-50/60 dark:bg-amber-500/5")}>
      <td className="px-3 py-2 font-medium">
        {field.label}
        {field.required ? (
          <span className="text-destructive" title="Mandatory">
            {" "}
            *
          </span>
        ) : null}
      </td>
      <td className="px-3 py-2">
        {mode ? (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            {mode === "correct" && field.dataType === "ENUM" ? (
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3"
                aria-label={inputLabel}
                value={text}
                onChange={(event) => setText(event.target.value)}
              >
                <option value="">Not known</option>
                {Object.entries(ITEM_SCOPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            ) : mode !== "correct" || isList || field.dataType === "TEXT" ? (
              <Textarea
                aria-label={inputLabel}
                autoFocus
                className="min-h-16"
                placeholder={
                  mode === "clarify"
                    ? "What has to be clarified?"
                    : mode === "exception"
                      ? "Why can suppliers quote without it?"
                      : VALUE_HINTS[field.dataType]
                }
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            ) : (
              <Input
                aria-label={inputLabel}
                autoFocus
                placeholder={field.dataType === "DATE" ? "YYYY-MM-DD" : undefined}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            )}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy || (mode !== "correct" && !text.trim())}>
                {mode === "correct" ? "Save" : "Ask"}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMode(null)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : field.value ? (
          <span className="whitespace-pre-wrap break-words">{field.value}</span>
        ) : (
          <span className={isBlocking(field) ? "font-medium text-destructive" : "text-muted-foreground"}>
            Not found
          </span>
        )}
        {field.clarification ? (
          <p className="mt-1 inline-flex items-start gap-1 text-xs text-amber-800 dark:text-amber-200">
            <MessageCircleQuestion className="mt-px size-3.5 shrink-0" />
            {field.clarification.note}
            {field.clarification.createdByName ? ` (${field.clarification.createdByName})` : ""}
          </p>
        ) : null}
        {exception && !field.value ? (
          <div className="mt-1 space-y-1 text-xs">
            <p>
              Exception: {APPROVAL_STATUS_LABELS[exception.status].toLowerCase()}
              {exception.reason ? `. ${exception.reason}` : ""}
            </p>
            <ApprovalActions task={exception} onDecided={onDecided} />
          </div>
        ) : null}
      </td>
      <td className="px-3 py-2">
        <Source evidence={field.evidence} onOpen={onOpenSource} />
      </td>
      <td className="px-3 py-2">
        {field.value || isReviewed(field) ? (
          <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", STATUS_TONE[field.status])}>
            {STATUS_LABELS[field.status]}
          </span>
        ) : null}
      </td>
      <td className="px-3 py-2">
        {editable && !mode ? (
          <div className="flex justify-end gap-1">
            {field.value && !isReviewed(field) ? (
              <Button type="button" size="sm" disabled={busy} aria-label={`Verify ${field.label}`} onClick={onVerify}>
                <Check />
                Verify
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              aria-label={`Correct ${field.label}`}
              onClick={() => open("correct")}
            >
              <Pencil />
              Correct
            </Button>
            {canAskException ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                aria-label={`Request exception for ${field.label}`}
                onClick={() => open("exception")}
              >
                Exception
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              aria-label={`Ask about ${field.label}`}
              title="Request clarification"
              onClick={() => open("clarify")}
            >
              <MessageCircleQuestion />
            </Button>
          </div>
        ) : null}
      </td>
    </tr>
  );
};
