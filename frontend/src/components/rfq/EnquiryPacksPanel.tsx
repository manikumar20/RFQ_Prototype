import {
  ENQUIRY_STATUSES,
  LINE_FIELD_LABELS,
  PRODUCT_MATCH_STATUSES,
  SUPPLIER_MATCH_STATUSES,
} from "@/constants/rfq";
import { EnquiryStatusRow } from "@/components/rfq/EnquiryStatusRow";
import { ReplyFiles } from "@/components/rfq/ReplyFiles";
import { CommaListCell, OverflowCell } from "@/components/table/OverflowText";
import { Checkbox } from "@/components/ui/checkbox";
import { toDateTimeDisplay } from "@/lib/dates";
import { displayValue } from "@/lib/format";
import { selectedCatalogLabel, type DraftLine } from "@/lib/rfqDraft";
import type { EnquiryState } from "@/types/approvals";
import type { SupplierEnquiry } from "@/types/rfq";

/** Reply text shown when there is no AI summary. */
const REPLY_PREVIEW_LENGTH = 400;

type PackRow = {
  key: string;
  /** Item numbers of every line behind the row. */
  itemNumbers: string[];
  productName: string;
  quantity: string;
  unitOfMeasure: string;
  /** In the pack: at least one of the row's lines is ticked. */
  included: boolean;
  /** Lines behind this row, by tick state (empty for sent packs). */
  tickedKeys: string[];
  untickedKeys: string[];
};

type PackCard = {
  key: string;
  supplierId: number;
  supplierName: string;
  /** Null when every item for this supplier is unticked (no draft pack). */
  enquiry: SupplierEnquiry | null;
  rows: PackRow[];
};

/** The catalogue product the server puts in the pack for this line. */
const packProductId = (line: DraftLine) => {
  const matches = line.productMatches.filter((match) => match.productId);
  const chosen =
    matches.find(
      (match) => match.matchStatus === PRODUCT_MATCH_STATUSES.CONFIRMED,
    ) ??
    [...matches].sort((left, right) => left.optionIndex - right.optionIndex)[0];
  return chosen?.productId ?? null;
};

/**
 * Same key the server uses to merge lines into one pack item: lines asking
 * for the same product, quantity and unit go to the supplier as one row.
 */
const packKey = (line: DraftLine) => {
  const productId = packProductId(line);
  return productId
    ? `${productId}|${line.quantity.trim()}|${line.unitOfMeasure.trim()}`
    : `line:${line.id}`;
};

/** A draft supplier's rows from its lines, merged the way the server merges them. */
const draftRows = (lines: DraftLine[], supplierId: number): PackRow[] => {
  const groups = new Map<
    string,
    { lines: DraftLine[]; ticked: string[]; unticked: string[] }
  >();
  lines.forEach((line) => {
    if (line.id === null || !line.isActive) return;
    const match = line.supplierMatches.find(
      (entry) => entry.supplierId === supplierId,
    );
    if (
      !match ||
      (match.matchStatus !== SUPPLIER_MATCH_STATUSES.SELECTED &&
        match.matchStatus !== SUPPLIER_MATCH_STATUSES.UNSELECTED)
    ) {
      return;
    }
    const key = packKey(line);
    const group = groups.get(key) ?? { lines: [], ticked: [], unticked: [] };
    group.lines.push(line);
    if (match.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED) {
      group.ticked.push(line.key);
    } else {
      group.unticked.push(line.key);
    }
    groups.set(key, group);
  });
  return [...groups.entries()].map(([key, group]) => {
    const first = group.lines[0] as DraftLine;
    return {
      key,
      itemNumbers: [
        ...new Set(
          group.lines.map((line) => line.customerItemNumber).filter(Boolean),
        ),
      ],
      productName: selectedCatalogLabel(first),
      quantity: first.quantity,
      unitOfMeasure: first.unitOfMeasure,
      included: group.ticked.length > 0,
      tickedKeys: group.ticked,
      untickedKeys: group.unticked,
    };
  });
};

/**
 * One card per supplier. Draft cards are built from the lines (ticked and
 * unticked), so an item can be ticked back in; ticking here is the same
 * switch as on the Suppliers tab. Sent packs show exactly what was sent.
 */
const buildCards = (
  enquiries: SupplierEnquiry[],
  lines: DraftLine[],
): PackCard[] => {
  const cards: PackCard[] = enquiries.map((enquiry) => ({
    key: `enquiry-${enquiry.id}`,
    supplierId: enquiry.supplierId,
    supplierName: enquiry.supplierName,
    enquiry,
    rows:
      enquiry.status === ENQUIRY_STATUSES.DRAFT
        ? draftRows(lines, enquiry.supplierId)
        : enquiry.items.map((item) => ({
            key: `sent-${item.lineItemId}`,
            itemNumbers: item.customerItemNumber
              ? [item.customerItemNumber]
              : [],
            productName: item.productName,
            quantity: item.quantity,
            unitOfMeasure: item.unitOfMeasure,
            included: true,
            tickedKeys: [],
            untickedKeys: [],
          })),
  }));

  // Every supplier on a line keeps a card, even with no saved pack (all its
  // items unticked, or ticked but not saved yet), so the list never changes.
  if (!enquiries.length) return cards;
  const withPack = new Set(enquiries.map((enquiry) => enquiry.supplierId));
  const withoutPack = new Map<number, string>();
  lines.forEach((line) =>
    line.supplierMatches.forEach((match) => {
      if (
        line.id !== null &&
        line.isActive &&
        (match.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED ||
          match.matchStatus === SUPPLIER_MATCH_STATUSES.UNSELECTED) &&
        !withPack.has(match.supplierId)
      ) {
        withoutPack.set(match.supplierId, match.supplierName);
      }
    }),
  );
  withoutPack.forEach((supplierName, supplierId) => {
    cards.push({
      key: `supplier-${supplierId}`,
      supplierId,
      supplierName,
      enquiry: null,
      rows: draftRows(lines, supplierId),
    });
  });

  return cards.sort((left, right) =>
    left.supplierName.localeCompare(right.supplierName),
  );
};

const rowMatches = (row: PackRow, query: string) =>
  row.productName.toLowerCase().includes(query) ||
  row.itemNumbers.some((number) => number.toLowerCase().includes(query));

export const EnquiryPacksPanel = ({
  enquiries,
  lines,
  query = "",
  states,
  onSetItems,
  onEditTerms,
  onChanged,
}: {
  enquiries: SupplierEnquiry[];
  /** Version, approval and delivery of each enquiry. */
  states: EnquiryState[];
  lines: DraftLine[];
  /**
   * Lower-cased search. A pack shows when its supplier matches (all rows) or
   * when some of its rows match (those rows). Counts and the supplier
   * checkbox still cover the whole pack.
   */
  query?: string;
  /** Ticks (selected) or unticks lines for one supplier; boxes change at once. */
  onSetItems: (
    supplierId: number,
    lineKeys: string[],
    selected: boolean,
  ) => void;
  onEditTerms: (enquiryId: number) => void;
  onChanged: () => void;
}) => {
  const cards = buildCards(enquiries, lines);
  if (cards.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No enquiries yet. Prepare them once the shortlist is approved.
      </p>
    );
  }
  const shown = cards.flatMap((card) => {
    if (!query || card.supplierName.toLowerCase().includes(query)) {
      return [{ card, visibleRows: card.rows }];
    }
    const visibleRows = card.rows.filter((row) => rowMatches(row, query));
    return visibleRows.length ? [{ card, visibleRows }] : [];
  });
  if (shown.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No enquiry packs match your search.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {shown.map(({ card, visibleRows }) => {
        const { enquiry } = card;
        const state = states.find((row) => row.enquiryId === enquiry?.id);
        const editable = !enquiry || enquiry.status === ENQUIRY_STATUSES.DRAFT;
        const includedCount = card.rows.filter((row) => row.included).length;
        const excludedCount = card.rows.length - includedCount;
        // Supplier checkbox = all items: ticked when every item is, dash when some.
        const allIncluded = card.rows.length > 0 && excludedCount === 0;
        const headerKeys = card.rows.flatMap((row) =>
          allIncluded ? row.tickedKeys : row.untickedKeys,
        );
        return (
          <div
            key={card.key}
            className="overflow-hidden rounded-md border bg-card shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                {editable ? (
                  <Checkbox
                    checked={allIncluded}
                    indeterminate={includedCount > 0 && !allIncluded}
                    disabled={headerKeys.length === 0}
                    aria-label={`Include all items for ${card.supplierName}`}
                    onCheckedChange={() =>
                      onSetItems(card.supplierId, headerKeys, !allIncluded)
                    }
                  />
                ) : null}
                <span className="text-sm font-medium">
                  {displayValue(card.supplierName)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {editable
                    ? `${includedCount} selected`
                    : `${includedCount} ${includedCount === 1 ? "item" : "items"}`}
                  {enquiry?.toEmail ? ` · ${enquiry.toEmail}` : ""}
                </span>
              </div>
            </div>
            {state ? (
              <EnquiryStatusRow
                enquiry={state}
                onEditTerms={() => onEditTerms(state.enquiryId)}
                onChanged={onChanged}
              />
            ) : null}
            <table className="w-full table-fixed text-sm">
              <colgroup>
                {editable ? <col className="w-10" /> : null}
                <col className="w-[14%]" />
                <col />
                <col className="w-[10%]" />
                <col className="w-[14%]" />
              </colgroup>
              <thead>
                <tr className="text-left text-sm font-bold text-foreground">
                  {editable ? (
                    <th className="px-3 py-2">
                      <span className="sr-only">Include</span>
                    </th>
                  ) : null}
                  <th className="px-3 py-2">{LINE_FIELD_LABELS.LINE_NO}</th>
                  <th className="px-3 py-2">
                    {LINE_FIELD_LABELS.PRODUCT_NAME}
                  </th>
                  <th className="px-3 py-2 text-right">
                    {LINE_FIELD_LABELS.QUANTITY}
                  </th>
                  <th className="px-3 py-2">{LINE_FIELD_LABELS.UOM}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {card.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={editable ? 5 : 4}
                      className="px-3 py-2.5 text-sm text-muted-foreground"
                    >
                      No line items in this pack.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row) => {
                    // Ticking adds every line behind the row; unticking removes them all.
                    const rowKeys = row.included
                      ? row.tickedKeys
                      : row.untickedKeys;
                    return (
                      <tr
                        key={`${card.key}-${row.key}`}
                        className={
                          row.included ? undefined : "text-muted-foreground"
                        }
                      >
                        {editable ? (
                          <td className="px-3 py-2.5">
                            <Checkbox
                              checked={row.included}
                              disabled={rowKeys.length === 0}
                              aria-label={`Include item ${row.itemNumbers.join(", ")} for ${card.supplierName}`}
                              onCheckedChange={() =>
                                onSetItems(
                                  card.supplierId,
                                  rowKeys,
                                  !row.included,
                                )
                              }
                            />
                          </td>
                        ) : null}
                        <td className="px-3 py-2.5">
                          <CommaListCell
                            items={row.itemNumbers}
                            emptyLabel="—"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <OverflowCell text={displayValue(row.productName)} />
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {row.quantity}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          <OverflowCell
                            text={displayValue(row.unitOfMeasure)}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            {(enquiry?.replies ?? []).length > 0 ? (
              <div className="space-y-2 border-t px-3 py-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Replies
                </p>
                {(enquiry?.replies ?? []).map((reply) => (
                  <div
                    key={reply.id}
                    className="rounded-md border bg-muted/30 p-3"
                  >
                    <p className="text-sm font-medium">
                      {displayValue(reply.fromEmail)}
                      {reply.isLate ? (
                        <span className="ml-2 text-xs text-destructive">
                          After the deadline
                        </span>
                      ) : null}
                      {reply.supersededBy ? (
                        <span className="ml-2 text-xs text-muted-foreground">
                          Replaced by a later reply
                        </span>
                      ) : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {reply.subject}
                      {reply.receivedAt
                        ? ` · ${toDateTimeDisplay(reply.receivedAt)}`
                        : ""}
                    </p>
                    {reply.aiSummary ? (
                      <p className="mt-2 text-sm">{reply.aiSummary}</p>
                    ) : (
                      <p className="mt-2 text-sm text-muted-foreground">
                        {reply.bodyText.slice(0, REPLY_PREVIEW_LENGTH) ||
                          "No message text."}
                      </p>
                    )}
                    <ReplyFiles files={reply.attachments} />
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};
