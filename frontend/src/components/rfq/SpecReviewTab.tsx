import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { PageStatus } from "@/components/feedback/PageStatus";
import { RestrictionCard } from "@/components/rfq/RfqPrimitives";
import { SpecReviewFieldRow } from "@/components/rfq/SpecReviewFieldRow";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { canVerifyTogether, isBlocking } from "@/lib/fieldValue";
import { ApiError } from "@/services/client";
import { openRfqDocument } from "@/services/rfqService";
import {
  correctField,
  getSpecReview,
  requestClarification,
  requestFieldException,
  verifyFields,
} from "@/services/specReviewService";
import type { FieldEvidence, SpecReview, SpecReviewField } from "@/types/evidence";

type SpecReviewTabProps = {
  rfqId: string;
  extracting: boolean;
  /** Edits on another tab would overwrite, or be lost to, a correction here. */
  unsavedChanges: boolean;
  /** Called after a value changed, so the other tabs can reload. */
  onValueChanged: () => void;
};

const HEADER_KEY = 0;

const messageOf = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;

export const SpecReviewTab = ({
  rfqId,
  extracting,
  unsavedChanges,
  onValueChanged,
}: SpecReviewTabProps) => {
  const [review, setReview] = useState<SpecReview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showEmpty, setShowEmpty] = useState(false);
  /** Sections the user opened or closed; others follow `openByDefault`. */
  const [toggled, setToggled] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (extracting) return;
    let cancelled = false;
    getSpecReview(rfqId)
      .then((data) => {
        if (!cancelled) setReview(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(messageOf(err, "Unable to load the review."));
      });
    return () => {
      cancelled = true;
    };
  }, [rfqId, extracting]);

  if (extracting) {
    return (
      <RestrictionCard
        title="Extraction is running"
        message="Fields can be reviewed when every document has been read."
      />
    );
  }
  if (!review) return <PageStatus loading={!error} error={error} />;

  const run = async (action: () => Promise<SpecReview>, changed = false) => {
    setBusy(true);
    try {
      setReview(await action());
      if (changed) onValueChanged();
      return true;
    } catch (err) {
      toast.error(messageOf(err, "Unable to save the review."));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const openSource = (evidence: FieldEvidence) => {
    if (!evidence.documentId) return;
    openRfqDocument(rfqId, evidence.documentId, evidence.documentName, evidence.page).catch(
      (err: unknown) => toast.error(messageOf(err, "Unable to open the document.")),
    );
  };
  const verify = (lineItemId: number | null, fields: SpecReviewField[]) =>
    run(() =>
      verifyFields(
        rfqId,
        fields.map(({ key, value }) => ({ lineItemId, key, value: value ?? "" })),
      ),
    );

  const editable = review.editable && !unsavedChanges;
  const blocking = review.lines.map((line) => line.fields.filter(isBlocking).length);
  const blockingTotal = blocking.reduce((sum, count) => sum + count, 0);
  const firstBlocked = review.lines[blocking.findIndex(Boolean)]?.lineItemId;

  const sections = [
    {
      id: HEADER_KEY,
      lineItemId: null,
      title: "RFQ details",
      fields: review.header,
      problems: [] as string[],
      left: 0,
      openByDefault: false,
    },
    ...review.lines.map((line, index) => ({
      id: line.lineItemId,
      lineItemId: line.lineItemId,
      title: `${line.customerItemNumber || "No item number"} · ${line.description}`,
      fields: line.fields,
      problems: line.problems,
      left: blocking[index] ?? 0,
      openByDefault: line.lineItemId === firstBlocked,
    })),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-sm">
          {review.lines.length === 0
            ? "There are no active line items to review."
            : review.readyForSourcing
              ? "All mandatory fields are verified."
              : `${blockingTotal} mandatory ${blockingTotal === 1 ? "field has" : "fields have"} to be verified or filled in before supplier matching.`}
        </p>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <Checkbox
            checked={showEmpty}
            aria-label="Show empty optional fields"
            onCheckedChange={setShowEmpty}
          />
          Show empty optional fields
        </label>
      </div>
      {unsavedChanges && review.editable ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          Save or undo your changes on the other tabs before reviewing.
        </p>
      ) : null}
      {sections.map((section) => {
        const open = toggled[section.id] ?? section.openByDefault;
        const visible = section.fields.filter(
          (field) => showEmpty || field.value || field.required || field.clarification,
        );
        const together = section.fields.filter(canVerifyTogether);
        return (
          <section key={section.id} className="rounded-lg border">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-semibold"
                aria-expanded={open}
                onClick={() => setToggled((current) => ({ ...current, [section.id]: !open }))}
              >
                {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                <span className="truncate">{section.title}</span>
              </button>
              {section.problems.length ? (
                <span className="inline-flex items-center gap-1 text-xs text-destructive">
                  <AlertTriangle className="size-3.5" />
                  {section.problems.join(" ")}
                </span>
              ) : null}
              {section.left ? (
                <span className="text-xs text-muted-foreground">{section.left} to check</span>
              ) : null}
              {open && editable && together.length > 1 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  title="Confirms the values found in their source text. The others have to be checked one by one."
                  onClick={() => void verify(section.lineItemId, together)}
                >
                  Verify {together.length} fields
                </Button>
              ) : null}
            </div>
            {open ? (
              <div className="overflow-x-auto border-t">
                <table className="w-full min-w-[960px] table-fixed text-sm">
                  <thead>
                    <tr className="border-b text-left font-bold">
                      <th className="w-48 px-3 py-2">Field</th>
                      <th className="px-3 py-2">Value</th>
                      <th className="px-3 py-2">Source</th>
                      <th className="w-28 px-3 py-2">Status</th>
                      <th className="w-72 px-3 py-2">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {visible.map((field) => {
                      const ref = { lineItemId: section.lineItemId, key: field.key };
                      return (
                        <SpecReviewFieldRow
                          key={field.key}
                          field={field}
                          editable={editable}
                          busy={busy}
                          onVerify={() => void verify(section.lineItemId, [field])}
                          onCorrect={(value) => run(() => correctField(rfqId, ref, value), true)}
                          onClarify={(note) => run(() => requestClarification(rfqId, ref, note))}
                          onRequestException={
                            section.lineItemId === null
                              ? undefined
                              : (reason) => run(() => requestFieldException(rfqId, ref, reason))
                          }
                          onDecided={() => void run(() => getSpecReview(rfqId), true)}
                          onOpenSource={openSource}
                        />
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
};
