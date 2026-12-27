import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Ellipsis,
  Loader2,
  TriangleAlert,
} from "lucide-react";
import { LineItemFields } from "@/components/rfq/LineItemFields";
import { RestrictionCard } from "@/components/rfq/RfqPrimitives";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  LINE_ITEM_DEACTIVATE_REASONS,
  LINE_ITEM_INACTIVE_REASON_LABELS,
  LINE_ITEM_INACTIVE_REASONS,
  LINE_FIELD_LABELS,
  RFQ_STATUSES,
  type LineItemDeactivateReason,
  type RfqStatus,
} from "@/constants/rfq";
import { displayValue } from "@/lib/format";
import {
  lineFieldErrors,
  manufacturerCount,
  type DraftLine,
  type PagedSlice,
} from "@/lib/rfqDraft";
import type { RfqLineItemInput } from "@/types/rfq";
import type { TemplateField } from "@/types/templates";
import { cn } from "@/lib/utils";

const LINE_ROW_GRID =
  "grid grid-cols-[6rem_minmax(0,1fr)_5.5rem_8rem_5rem_7.5rem_4rem_5.5rem] items-center gap-x-3 text-sm";

export type DeactivateReason = LineItemDeactivateReason;

type RfqLineItemsPanelProps = {
  extracting: boolean;
  rfqStatus: RfqStatus;
  lineItemsReady: boolean;
  lines: DraftLine[];
  pagedLines: PagedSlice<DraftLine>;
  extraFieldDefs: TemplateField[];
  showInactive: boolean;
  canChangeActive: boolean;
  activeBusyKey: string | null;
  saving: boolean;
  onToggle: (key: string) => void;
  onChange: (key: string, value: RfqLineItemInput) => void;
  onSetActive: (
    key: string,
    isActive: boolean,
    reason?: DeactivateReason,
  ) => void;
};

export const RfqLineItemsPanel = ({
  extracting,
  rfqStatus,
  lineItemsReady,
  lines,
  pagedLines,
  extraFieldDefs,
  showInactive,
  canChangeActive,
  activeBusyKey,
  saving,
  onToggle,
  onChange,
  onSetActive,
}: RfqLineItemsPanelProps) => {
  const [pendingSwitch, setPendingSwitch] = useState<{
    key: string;
    isActive: boolean;
    itemNumber: string;
  } | null>(null);
  // The open line is shown read-only until its Edit (pencil) is pressed.
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const openLine = pagedLines.items.find((line) => line.open);
  const openKey = openLine?.key ?? null;

  useEffect(() => {
    if (!openLine) {
      setEditingKey(null);
      return;
    }
    // New lines, and lines that block saving, open ready to edit.
    const errors = lineFieldErrors(openLine);
    setEditingKey(
      openLine.id === null || errors.description || errors.quantity
        ? openLine.key
        : null,
    );
  }, [openKey]);

  if (!lineItemsReady) {
    return (
      <RestrictionCard
        title={
          extracting || rfqStatus === RFQ_STATUSES.EXTRACTION
            ? "Extraction is still running"
            : "Line items are not ready"
        }
        message={
          extracting || rfqStatus === RFQ_STATUSES.EXTRACTION
            ? "Line items appear on this ticket when extraction finishes."
            : "Upload and extract documents first. Matching and suppliers come after review."
        }
      />
    );
  }

  const savedLines = lines.filter((line) => line.id !== null);
  const inactiveCount = savedLines.filter((line) => !line.isActive).length;
  const incompleteCount = savedLines.filter(
    (line) => line.isActive && line.missingRequiredFields.length > 0,
  ).length;
  const itemNumberById = new Map(
    savedLines.map((line) => [line.id, line.customerItemNumber]),
  );

  return (
    <div>
      {incompleteCount > 0 ? (
        <p className="inline-flex items-center gap-1 px-4 pb-2 text-sm text-amber-700 dark:text-amber-300">
          <TriangleAlert className="size-3.5" />
          {incompleteCount} {incompleteCount === 1 ? "line" : "lines"} missing
          required fields
        </p>
      ) : null}
      {lines.length === 0 && !extracting ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No line items yet.
        </p>
      ) : null}
      {lines.length > 0 && pagedLines.total === 0 ? (
        <p className="px-3 py-6 text-sm text-muted-foreground">
          {inactiveCount > 0 && !showInactive
            ? "No active line items match. Tick Inactive to see the rest."
            : "No line items match your search."}
        </p>
      ) : null}
      {pagedLines.items.length > 0 ? (
        <div className="space-y-2">
          <div className="px-px">
            <div
              className={cn(
                LINE_ROW_GRID,
                "px-4 py-2 text-sm font-bold text-foreground",
              )}
            >
              <span className="truncate">{LINE_FIELD_LABELS.LINE_NO}</span>
              <span className="truncate">{LINE_FIELD_LABELS.PRODUCT_NAME}</span>
              <span className="truncate">{LINE_FIELD_LABELS.QUANTITY}</span>
              <span className="truncate">{LINE_FIELD_LABELS.UOM}</span>
              <span className="truncate">{LINE_FIELD_LABELS.CURRENCY}</span>
              <span className="truncate">
                {LINE_FIELD_LABELS.MANUFACTURERS}
              </span>
              <span className="truncate">{LINE_FIELD_LABELS.ACTIVE}</span>
              <span />
            </div>
          </div>
          {pagedLines.items.map((line) => {
            const errors = lineFieldErrors(line);
            const missingRequired = Boolean(
              errors.description || errors.quantity,
            );
            const inactive = !line.isActive;
            const missingFields = inactive ? [] : line.missingRequiredFields;
            const replacedBy =
              line.inactiveReason === LINE_ITEM_INACTIVE_REASONS.SUPERSEDED &&
              line.supersededBy
                ? itemNumberById.get(line.supersededBy)
                : undefined;
            const busy = activeBusyKey === line.key;
            return (
              <div
                key={line.key}
                className={cn(
                  "overflow-hidden rounded-lg border bg-card",
                  inactive && "bg-muted/40 text-muted-foreground",
                  line.open && "border-l-4 border-l-primary shadow-sm",
                  missingRequired && "border-l-4 border-l-destructive",
                )}
                aria-invalid={missingRequired}
              >
                <div
                  className={cn(
                    LINE_ROW_GRID,
                    "w-full cursor-pointer px-4 py-2.5 text-left hover:bg-muted/40",
                    line.open && "border-b bg-muted/30",
                  )}
                  role="button"
                  tabIndex={0}
                  aria-expanded={line.open}
                  onClick={() => onToggle(line.key)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onToggle(line.key);
                    }
                  }}
                >
                  <span className="truncate text-muted-foreground">
                    {displayValue(line.customerItemNumber)}
                  </span>
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        "truncate font-medium",
                        inactive && "line-through",
                      )}
                    >
                      {displayValue(
                        line.productName.trim() || line.description,
                      )}
                    </span>
                    {inactive ? (
                      <span
                        className="inline-flex shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                        title={
                          replacedBy
                            ? `Replaced by item ${replacedBy}`
                            : undefined
                        }
                      >
                        {line.inactiveReason
                          ? LINE_ITEM_INACTIVE_REASON_LABELS[
                              line.inactiveReason
                            ]
                          : "Inactive"}
                      </span>
                    ) : null}
                    {missingFields.length > 0 ? (
                      <span
                        className="inline-flex min-w-0 max-w-[60%] shrink items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                        title={`Missing: ${missingFields.join(", ")}`}
                      >
                        <TriangleAlert className="size-3 shrink-0" />
                        <span className="truncate">
                          Missing: {missingFields.join(", ")}
                        </span>
                      </span>
                    ) : null}
                  </span>
                  <span className="truncate tabular-nums">
                    {displayValue(line.quantity)}
                  </span>
                  <span className="truncate">
                    {displayValue(line.unitOfMeasure)}
                  </span>
                  <span className="truncate">
                    {displayValue(line.currency)}
                  </span>
                  <span className="truncate tabular-nums">
                    {manufacturerCount(line)}
                  </span>
                  <span className="flex items-center">
                    {line.id !== null ? (
                      <Switch
                        checked={line.isActive}
                        disabled={!canChangeActive || busy || saving}
                        onCheckedChange={(checked) =>
                          setPendingSwitch({
                            key: line.key,
                            isActive: checked,
                            itemNumber: line.customerItemNumber,
                          })
                        }
                        aria-label={
                          line.isActive
                            ? "Set line item inactive"
                            : "Set line item active"
                        }
                      />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </span>
                  <span
                    className="flex w-full items-center justify-end gap-1"
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    {line.id !== null ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="bg-background"
                            aria-label="Line item actions"
                            disabled={!canChangeActive || busy || saving}
                          >
                            {busy ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <Ellipsis />
                            )}
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          {inactive ? (
                            <DropdownMenuItem
                              onSelect={() => onSetActive(line.key, true)}
                            >
                              Set active
                            </DropdownMenuItem>
                          ) : (
                            <>
                              <DropdownMenuLabel className="text-xs text-muted-foreground">
                                Set inactive
                              </DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              {LINE_ITEM_DEACTIVATE_REASONS.map((reason) => (
                                <DropdownMenuItem
                                  key={reason.value}
                                  onSelect={() =>
                                    onSetActive(line.key, false, reason.value)
                                  }
                                >
                                  {reason.label}
                                </DropdownMenuItem>
                              ))}
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="hover:bg-transparent"
                      aria-label={
                        line.open ? "Collapse line item" : "Expand line item"
                      }
                      onClick={() => onToggle(line.key)}
                    >
                      {line.open ? <ChevronUp /> : <ChevronDown />}
                    </Button>
                  </span>
                </div>
                {line.open ? (
                  <LineItemFields
                    idPrefix={line.key}
                    value={line}
                    extraFieldDefs={extraFieldDefs}
                    missingFields={missingFields}
                    editing={editingKey === line.key}
                    onEditingChange={(editing) =>
                      setEditingKey(editing ? line.key : null)
                    }
                    onChange={(value) => onChange(line.key, value)}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
      <ConfirmDialog
        open={pendingSwitch !== null}
        title={
          pendingSwitch?.isActive
            ? "Set line item active?"
            : "Set line item inactive?"
        }
        description={
          !pendingSwitch
            ? ""
            : pendingSwitch.isActive
              ? `Item ${pendingSwitch.itemNumber || "(no number)"} will be included in supplier matching and enquiries again.`
              : `Item ${pendingSwitch.itemNumber || "(no number)"} will be left out of supplier matching and enquiries. You can set it active again later.`
        }
        confirmLabel={pendingSwitch?.isActive ? "Set Active" : "Set Inactive"}
        onCancel={() => setPendingSwitch(null)}
        onConfirm={() => {
          const change = pendingSwitch;
          setPendingSwitch(null);
          if (change) onSetActive(change.key, change.isActive);
        }}
      />
    </div>
  );
};
