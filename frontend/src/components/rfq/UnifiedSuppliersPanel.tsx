import { useState } from "react";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import {
  RestrictionCard,
  SectionHeading,
} from "@/components/rfq/RfqPrimitives";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  LINE_ENQUIRY_STATE_LABELS,
  LINE_ENQUIRY_STATE_TONE,
  LINE_FIELD_LABELS,
  type LineEnquiryState,
  PRODUCT_MATCH_METHOD_LABELS,
  PRODUCT_MATCH_METHODS,
  SUPPLIER_MATCH_METHOD_LABELS,
  SUPPLIER_MATCH_STATUSES,
} from "@/constants/rfq";
import { displayValue } from "@/lib/format";
import {
  catalogNeedsPick,
  catalogProductMatches,
  lineNeedsSupplierReview,
  selectedCatalogLabel,
  selectedCatalogMatch,
  selectedSupplierMatches,
  type DraftLine,
} from "@/lib/rfqDraft";
import {
  NEW_SUPPLIER_OPTION,
  NewSupplierForm,
} from "@/components/rfq/NewSupplierForm";
import { SupplierCheck, supplierCheckOf } from "@/components/rfq/SupplierCheck";
import type { SourcingView } from "@/types/approvals";
import type { Supplier, SupplierInput } from "@/types/rfq";
import { cn } from "@/lib/utils";
import { CommaListCell, OverflowCell } from "@/components/table/OverflowText";

const SUPPLIER_ROW_GRID =
  "grid grid-cols-[6.5rem_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)_9rem_2.5rem] items-center gap-x-3 text-sm";

type UnifiedSuppliersPanelProps = {
  lines: DraftLine[];
  coverageLines: DraftLine[];
  suppliers: Supplier[];
  canSelect: boolean;
  selectingKey: string | null;
  addingKey: string | null;
  confirmingMatchKey: string | null;
  selectedSupplierByLine: Record<string, string>;
  matchingRunning: boolean;
  matchingCompleted: boolean;
  onSelectSupplier: (lineKey: string, supplierId: number) => void;
  onAddSupplier: (lineKey: string) => void;
  onChangeAddSupplier: (lineKey: string, supplierId: string) => void;
  onConfirmCatalog: (key: string, optionIndex: number) => void;
  /** Admins can create a supplier from a line's Add supplier dropdown. */
  canCreateSupplier: boolean;
  onCreateSupplier: (lineKey: string, input: SupplierInput) => void;
  /** Where each line stands in the enquiry process. */
  enquiryStateFor: (line: DraftLine) => LineEnquiryState;
  /** Null while it is loading. */
  sourcing: SourcingView | null;
  sourcingBusy: boolean;
  onRequestException: (
    lineItemId: number,
    supplierId: number,
    reason: string,
  ) => Promise<boolean>;
  onSourcingChanged: () => void;
};

const makerPairs = (line: DraftLine) => {
  const fromLine = (line.manufacturers ?? [])
    .map((option) => ({
      name: option.name.trim(),
      partNumber: option.partNumber.trim(),
    }))
    .filter((option) => option.name || option.partNumber);
  if (fromLine.length > 0) return fromLine;
  const catalog = selectedCatalogMatch(line);
  const name = (catalog?.manufacturerName || line.manufacturer).trim();
  const partNumber = (catalog?.partNumber || line.partNumber).trim();
  if (!name && !partNumber) return [];
  return [{ name, partNumber }];
};

const productCell = (line: DraftLine) => {
  const pairs = makerPairs(line);
  const manufacturers = pairs.map((pair) => pair.name).filter(Boolean);
  const partNumbers = pairs.map((pair) => pair.partNumber).filter(Boolean);
  if (catalogNeedsPick(line)) {
    return {
      title: selectedCatalogLabel(line),
      detail: `${catalogProductMatches(line).length} catalogue options — pick one`,
      manufacturers,
      partNumbers,
      warn: true,
    };
  }
  const catalog = selectedCatalogMatch(line);
  if (catalog?.productId) {
    return {
      title: displayValue(catalog.productName || line.productName),
      detail: "",
      manufacturers,
      partNumbers,
      warn: false,
    };
  }
  return {
    title: displayValue(line.productName),
    detail: "No Catalogue Match",
    manufacturers,
    partNumbers,
    warn: true,
  };
};

export const UnifiedSuppliersPanel = ({
  lines,
  coverageLines,
  suppliers,
  canSelect,
  selectingKey,
  addingKey,
  confirmingMatchKey,
  selectedSupplierByLine,
  matchingRunning,
  matchingCompleted,
  onSelectSupplier,
  onAddSupplier,
  onChangeAddSupplier,
  onConfirmCatalog,
  canCreateSupplier,
  onCreateSupplier,
  enquiryStateFor,
  sourcing,
  sourcingBusy,
  onRequestException,
  onSourcingChanged,
}: UnifiedSuppliersPanelProps) => {
  const [openKey, setOpenKey] = useState<string | null>(null);

  if (matchingRunning) {
    return (
      <RestrictionCard
        title="Matching is in progress"
        message="Suppliers appear here when product matching finishes."
      />
    );
  }
  if (!matchingCompleted) {
    return (
      <RestrictionCard
        title="Product matching is required"
        message="Click Next on Line Items to match catalogue products and suppliers."
      />
    );
  }
  if (coverageLines.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No line items match your search or filter.
      </p>
    );
  }

  return (
    <div>
      <div className="px-px">
        <div
          className={cn(
            SUPPLIER_ROW_GRID,
            "px-4 py-2 text-sm font-bold text-foreground",
          )}
        >
          <span className="truncate">{LINE_FIELD_LABELS.LINE_NO}</span>
          <span className="truncate">{LINE_FIELD_LABELS.PRODUCT_NAME}</span>
          <span className="truncate">{LINE_FIELD_LABELS.MANUFACTURER}</span>
          <span className="truncate">{LINE_FIELD_LABELS.PART_NUMBER}</span>
          <span className="truncate">{LINE_FIELD_LABELS.SUPPLIERS}</span>
          <span className="truncate">Enquiry Status</span>
          <span />
        </div>
      </div>
      <div className="space-y-2">
        {lines.map((line) => {
          const open = openKey === line.key;
          const needsReview = lineNeedsSupplierReview(line);
          const product = productCell(line);
          // Every supplier linked to the line, ticked or not; only ticked
          // ones (selected) get the line in their enquiry.
          const linked = line.supplierMatches;
          const selected = selectedSupplierMatches(line);
          const catalogOptions = catalogProductMatches(line);
          const usedIds = new Set(linked.map((match) => match.supplierId));
          const available = suppliers.filter(
            (supplier) => !usedIds.has(supplier.id),
          );
          const creatingNew =
            canCreateSupplier &&
            selectedSupplierByLine[line.key] === NEW_SUPPLIER_OPTION;
          return (
            <div
              key={line.key}
              className={cn(
                "overflow-hidden rounded-lg border bg-card",
                open && "shadow-sm",
                needsReview
                  ? "border-l-4 border-l-destructive"
                  : open
                    ? "border-l-4 border-l-primary"
                    : undefined,
              )}
            >
              <div
                className={cn(
                  SUPPLIER_ROW_GRID,
                  "w-full cursor-pointer px-4 py-3 text-left hover:bg-muted/40",
                  open && "border-b bg-muted/30",
                )}
                role="button"
                tabIndex={0}
                aria-expanded={open}
                onClick={() => setOpenKey(open ? null : line.key)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setOpenKey(open ? null : line.key);
                  }
                }}
              >
                <OverflowCell
                  text={displayValue(line.customerItemNumber)}
                  className="font-medium"
                />
                <span className="min-w-0">
                  <OverflowCell text={product.title} />
                  {product.detail ? (
                    <OverflowCell
                      text={product.detail}
                      className={cn(
                        "text-xs",
                        product.warn
                          ? "text-destructive"
                          : "text-muted-foreground",
                      )}
                    />
                  ) : null}
                </span>
                <CommaListCell
                  items={product.manufacturers}
                  emptyLabel="—"
                  className="text-muted-foreground"
                />
                <CommaListCell
                  items={product.partNumbers}
                  emptyLabel="—"
                  className="text-muted-foreground"
                />
                <CommaListCell
                  items={selected.map((match) => match.supplierName)}
                  emptyLabel={
                    linked.length ? "None selected" : "No Catalogue Match"
                  }
                  className={
                    selected.length === 0
                      ? "text-destructive"
                      : "text-muted-foreground"
                  }
                />
                <span>
                  <span
                    className={cn(
                      "inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
                      LINE_ENQUIRY_STATE_TONE[enquiryStateFor(line)],
                    )}
                  >
                    {LINE_ENQUIRY_STATE_LABELS[enquiryStateFor(line)]}
                  </span>
                </span>
                <span className="flex justify-end text-muted-foreground">
                  {open ? (
                    <ChevronUp className="size-4" />
                  ) : (
                    <ChevronDown className="size-4" />
                  )}
                </span>
              </div>
              {open ? (
                <div className="space-y-4 px-4 py-3">
                  {catalogNeedsPick(line) ? (
                    <section>
                      <SectionHeading>Pick catalogue product</SectionHeading>
                      <ul className="overflow-hidden rounded-md border bg-background">
                        {catalogOptions.map((match) => {
                          const matchKey = `${line.key}:${match.optionIndex}`;
                          return (
                            <li
                              key={matchKey}
                              className="flex items-center justify-between gap-3 border-b px-3 py-2 last:border-b-0"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">
                                  {displayValue(match.manufacturerName)}
                                </p>
                                <p className="truncate text-xs text-muted-foreground">
                                  {displayValue(match.partNumber)}
                                  {match.matchMethod !==
                                    PRODUCT_MATCH_METHODS.NONE &&
                                  PRODUCT_MATCH_METHOD_LABELS[match.matchMethod]
                                    ? ` · ${PRODUCT_MATCH_METHOD_LABELS[match.matchMethod]}`
                                    : ""}
                                </p>
                              </div>
                              {canSelect && line.id ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={confirmingMatchKey === matchKey}
                                  onClick={() =>
                                    onConfirmCatalog(
                                      line.key,
                                      match.optionIndex,
                                    )
                                  }
                                >
                                  {confirmingMatchKey === matchKey ? (
                                    <Loader2 className="animate-spin" />
                                  ) : null}
                                  Use
                                </Button>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ) : null}
                  <section>
                    <SectionHeading>Suppliers</SectionHeading>
                    {linked.length === 0 ? (
                      <p className="mb-3 text-sm text-muted-foreground">
                        No Catalogue Match. Add a supplier below.
                      </p>
                    ) : (
                      <>
                        <p className="mb-2 text-xs text-muted-foreground">
                          Only ticked suppliers get this item in their enquiry.
                        </p>
                        <ul className="mb-3 divide-y rounded-md border bg-background md:max-w-3xl">
                          {linked.map((match) => {
                            const busyKey = `${line.key}:${match.supplierId}`;
                            const busy = selectingKey === busyKey;
                            const ticked =
                              match.matchStatus ===
                              SUPPLIER_MATCH_STATUSES.SELECTED;
                            const method =
                              SUPPLIER_MATCH_METHOD_LABELS[match.matchMethod];
                            const { check, exception, barred } =
                              supplierCheckOf(sourcing, line.id, match.supplierId);
                            return (
                              <li key={match.supplierId}>
                                <div className="flex items-center gap-3 px-3 py-2 text-sm">
                                  {busy ? (
                                    <Loader2 className="size-4 animate-spin text-muted-foreground" />
                                  ) : (
                                    <Checkbox
                                      checked={ticked}
                                      disabled={!canSelect || (barred && !ticked)}
                                      // Unticked suppliers stay listed but get no enquiry.
                                      onCheckedChange={() =>
                                        onSelectSupplier(
                                          line.key,
                                          match.supplierId,
                                        )
                                      }
                                      aria-label={`Send this item to ${match.supplierName}`}
                                    />
                                  )}
                                  <span
                                    className={`min-w-0 flex-1 truncate ${ticked ? "" : "text-muted-foreground"}`}
                                  >
                                    {displayValue(match.supplierName)}
                                  </span>
                                  {method ? (
                                    <span className="shrink-0 text-xs text-muted-foreground">
                                      {method}
                                    </span>
                                  ) : null}
                                </div>
                                {check ? (
                                  <SupplierCheck
                                    supplierName={match.supplierName}
                                    check={check}
                                    exception={exception}
                                    editable={canSelect}
                                    busy={sourcingBusy}
                                    onRequestException={(reason) =>
                                      onRequestException(
                                        check.lineItemId,
                                        match.supplierId,
                                        reason,
                                      )
                                    }
                                    onChanged={onSourcingChanged}
                                  />
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    )}
                    {canSelect ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Select
                          value={selectedSupplierByLine[line.key] ?? ""}
                          onValueChange={(value) =>
                            onChangeAddSupplier(line.key, value)
                          }
                        >
                          <SelectTrigger className="w-[260px]">
                            <SelectValue placeholder="Add supplier" />
                          </SelectTrigger>
                          <SelectContent>
                            {canCreateSupplier ? (
                              <SelectItem
                                value={NEW_SUPPLIER_OPTION}
                                className="font-medium text-primary"
                              >
                                + New supplier
                              </SelectItem>
                            ) : null}
                            {available.map((supplier) => (
                              <SelectItem
                                key={supplier.id}
                                value={String(supplier.id)}
                              >
                                {supplier.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {creatingNew ? null : (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={
                              !selectedSupplierByLine[line.key] ||
                              addingKey === line.key
                            }
                            onClick={() => onAddSupplier(line.key)}
                          >
                            {addingKey === line.key ? (
                              <Loader2 className="animate-spin" />
                            ) : null}
                            Add
                          </Button>
                        )}
                      </div>
                    ) : null}
                    {canSelect && creatingNew ? (
                      <NewSupplierForm
                        key={line.key}
                        idPrefix={line.key}
                        productName={
                          selectedCatalogMatch(line)?.productId
                            ? selectedCatalogLabel(line)
                            : null
                        }
                        creating={addingKey === line.key}
                        onCreate={(input) => onCreateSupplier(line.key, input)}
                        onCancel={() => onChangeAddSupplier(line.key, "")}
                      />
                    ) : null}
                  </section>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};
