import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  FileText,
  ListPlus,
  Loader2,
  MailCheck,
  MailOpen,
  PackagePlus,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { PageStatus } from "@/components/feedback/PageStatus";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DOCUMENT_EXTRACTION_STATUSES,
  ENQUIRY_STATUSES,
  PRODUCT_MATCH_STATUSES,
  RFQ_SOURCE_LABELS,
  RFQ_SOURCES,
  RFQ_STATUS_LABELS,
  RFQ_STATUS_TONE,
  SUPPLIER_MATCH_METHOD_LABELS,
  SUPPLIER_MATCH_STATUS_LABELS,
} from "@/constants/rfq";
import { toReceivedDisplay } from "@/lib/dates";
import { OverflowCell } from "@/components/table/OverflowText";
import { dash } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ApiError } from "@/services/client";
import { getRfq } from "@/services/rfqService";
import type {
  EnquiryReply,
  Rfq,
  RfqDetail,
  RfqDocument,
  RfqLineItem,
  SupplierEnquiry,
} from "@/types/rfq";

type ChangeKind =
  | "created"
  | "assignment"
  | "documents"
  | "lines"
  | "enquiries"
  | "replies";

type ChangeEvent = {
  id: string;
  kind: ChangeKind;
  at: Date;
  title: string;
  summary: string;
  details: string[];
};

const MARK: Record<ChangeKind, { icon: LucideIcon; tone: string }> = {
  created: {
    icon: PackagePlus,
    tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
  assignment: {
    icon: UserRound,
    tone: "bg-cyan-500/15 text-cyan-800 dark:text-cyan-300",
  },
  documents: {
    icon: FileText,
    tone: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  lines: {
    icon: ListPlus,
    tone: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  },
  enquiries: {
    icon: MailCheck,
    tone: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  },
  replies: {
    icon: MailOpen,
    tone: "bg-violet-500/15 text-violet-800 dark:text-violet-300",
  },
};

const EXTRACTION_LABELS: Record<string, string> = {
  [DOCUMENT_EXTRACTION_STATUSES.PENDING]: "Waiting to extract",
  [DOCUMENT_EXTRACTION_STATUSES.RUNNING]: "Extracting",
  [DOCUMENT_EXTRACTION_STATUSES.COMPLETED]: "Extracted",
  [DOCUMENT_EXTRACTION_STATUSES.FAILED]: "Extraction failed",
};

const KIND_RANK: Record<ChangeKind, number> = {
  replies: 6,
  enquiries: 5,
  lines: 4,
  documents: 3,
  assignment: 2,
  created: 1,
};

const clean = (value: string | null | undefined) => value?.trim() ?? "";

const toDate = (value: string | null | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

const dayLabel = (date: Date) => {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(date) === dayKey(today)) return "Today";
  if (dayKey(date) === dayKey(yesterday)) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
};

const timeLabel = (date: Date) => {
  const hour = date.getHours();
  const hour12 = hour % 12 || 12;
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const period = hour >= 12 ? "pm" : "am";
  return `${String(hour12).padStart(2, "0")}:${minutes} ${period}`;
};

const lineTitle = (line: RfqLineItem) => {
  const item = clean(line.customerItemNumber);
  const name =
    clean(line.productName) || clean(line.description) || "Untitled item";
  return item ? `Item ${item} · ${name}` : name;
};

const lineSummary = (line: RfqLineItem, source?: RfqDocument) => {
  const qty =
    clean(line.quantity) && clean(line.unitOfMeasure)
      ? `${line.quantity} ${line.unitOfMeasure}`
      : clean(line.quantity);
  const match = (line.productMatches ?? []).find(
    (row) =>
      row.matchStatus !== PRODUCT_MATCH_STATUSES.NONE && clean(row.productName),
  );
  const supplier = (line.supplierMatches ?? [])[0];
  const product =
    match &&
    `${match.matchStatus === PRODUCT_MATCH_STATUSES.CONFIRMED ? "Confirmed" : "Suggested"} product: ${match.productName}`;
  const supplierLabel = supplier
    ? `${SUPPLIER_MATCH_STATUS_LABELS[supplier.matchStatus] ?? "Suggested"} supplier: ${supplier.supplierName}${
        SUPPLIER_MATCH_METHOD_LABELS[supplier.matchMethod]
          ? ` · ${SUPPLIER_MATCH_METHOD_LABELS[supplier.matchMethod]}`
          : ""
      }`
    : "";
  return [
    qty,
    clean(line.manufacturer),
    clean(line.partNumber),
    source?.fileName,
    product,
    supplierLabel,
  ]
    .filter(Boolean)
    .join(" · ");
};

const buildChanges = (rfq: RfqDetail): ChangeEvent[] => {
  const events: ChangeEvent[] = [];
  const lines = (rfq.lineItems ?? []).filter((line) => !line.isDraft);
  const documents = (rfq.documents ?? []).filter((doc) => !doc.isDraft);
  const createdAt = toDate(rfq.createdAt);

  if (createdAt) {
    const summary = [
      clean(rfq.customer),
      clean(rfq.customerRfqNumber) ? `RFQ ${rfq.customerRfqNumber}` : "",
      clean(rfq.docNumber) ? `DOC ${rfq.docNumber}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    events.push({
      id: "created",
      kind: "created",
      at: createdAt,
      title: "RFQ created",
      summary: summary || "RFQ record created",
      details:
        rfq.source === RFQ_SOURCES.EMAIL && clean(rfq.emailSubject)
          ? [`Email: ${rfq.emailSubject}`]
          : [],
    });
  }

  if (clean(rfq.assignedUserName) && createdAt) {
    events.push({
      id: "assigned",
      kind: "assignment",
      at: createdAt,
      title: `Assigned to ${rfq.assignedUserName}`,
      summary: "Current assignee",
      details: [],
    });
  }

  for (const doc of documents) {
    const at = toDate(doc.uploadedAt) ?? createdAt;
    if (!at) continue;
    const extracted = lines.filter(
      (line) => line.sourceDocumentId === doc.id,
    ).length;
    events.push({
      id: `doc-${doc.id}`,
      kind: "documents",
      at,
      title: `${doc.fileName} added`,
      summary: [
        doc.uploadedByName
          ? `Uploaded by ${doc.uploadedByName}`
          : "Document uploaded",
        EXTRACTION_LABELS[doc.extractionStatus ?? ""] ?? "",
        extracted ? `${extracted} line item${extracted === 1 ? "" : "s"}` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      details: [],
    });
  }

  for (const line of lines) {
    const source = documents.find((doc) => doc.id === line.sourceDocumentId);
    const at = toDate(source?.uploadedAt) ?? createdAt;
    if (!at) continue;
    events.push({
      id: `line-${line.id}`,
      kind: "lines",
      at,
      title: `Line item added · ${lineTitle(line)}`,
      summary: lineSummary(line, source) || "Added on the RFQ",
      details: [],
    });
  }

  for (const enquiry of rfq.enquiries ?? []) {
    events.push(...enquiryChanges(enquiry));
  }

  return events.sort(
    (a, b) =>
      b.at.getTime() - a.at.getTime() || KIND_RANK[b.kind] - KIND_RANK[a.kind],
  );
};

const enquiryChanges = (enquiry: SupplierEnquiry): ChangeEvent[] => {
  const events: ChangeEvent[] = [];
  const sentAt = toDate(enquiry.sentAt);
  if (sentAt && enquiry.status === ENQUIRY_STATUSES.SENT) {
    const count = enquiry.items?.length ?? 0;
    events.push({
      id: `enquiry-${enquiry.id}`,
      kind: "enquiries",
      at: sentAt,
      title: `Enquiry sent to ${enquiry.supplierName}`,
      summary: count
        ? `${count} line item${count === 1 ? "" : "s"}`
        : "Supplier enquiry sent",
      details: [],
    });
  }
  for (const reply of enquiry.replies ?? []) {
    events.push(...replyChange(enquiry, reply));
  }
  return events;
};

const replyChange = (
  enquiry: SupplierEnquiry,
  reply: EnquiryReply,
): ChangeEvent[] => {
  const at = toDate(reply.receivedAt);
  if (!at) return [];
  const note = clean(reply.aiSummary) || clean(reply.bodyText);
  return [
    {
      id: `reply-${reply.id}`,
      kind: "replies",
      at,
      title: `Reply from ${enquiry.supplierName}`,
      summary:
        clean(reply.subject) ||
        clean(reply.fromEmail) ||
        "Supplier reply received",
      details: note ? [note] : [],
    },
  ];
};

const RfqChangeTimeline = ({
  rfqId,
  onLatest,
}: {
  rfqId: number;
  onLatest: (title: string) => void;
}) => {
  const [detail, setDetail] = useState<RfqDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const onLatestRef = useRef(onLatest);
  onLatestRef.current = onLatest;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    getRfq(String(rfqId))
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setDetail(null);
          setError(
            err instanceof ApiError ? err.message : "Unable to load changes.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rfqId, reloadKey]);

  const events = useMemo(() => (detail ? buildChanges(detail) : []), [detail]);

  useEffect(() => {
    if (events[0]) onLatestRef.current(events[0].title);
  }, [events]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading changes…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-between gap-3 px-4 py-5 text-sm">
        <p className="text-destructive">{error}</p>
        <button
          type="button"
          className="text-sm font-medium text-primary hover:underline"
          onClick={() => setReloadKey((current) => current + 1)}
        >
          Try again
        </button>
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <p className="px-4 py-6 text-sm text-muted-foreground">
        No changes recorded yet.
      </p>
    );
  }

  const groups: { key: string; label: string; items: ChangeEvent[] }[] = [];
  for (const event of events) {
    const key = dayKey(event.at);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(event);
    else groups.push({ key, label: dayLabel(event.at), items: [event] });
  }

  return (
    <div className="max-h-[28rem] overflow-auto px-4 py-3">
      <p className="pb-3 text-xs font-medium text-muted-foreground">
        {events.length} change{events.length === 1 ? "" : "s"} · latest first
      </p>
      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <section key={group.key}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {group.label}
            </h3>
            <ol className="relative ml-3 border-l border-border">
              {group.items.map((event, index) => {
                const Icon = MARK[event.kind].icon;
                const latest = group === groups[0] && index === 0;
                return (
                  <li key={event.id} className="relative pb-4 pl-6 last:pb-0">
                    <span
                      className={cn(
                        "absolute -left-3 top-0 flex size-6 items-center justify-center rounded-full ring-4 ring-background",
                        MARK[event.kind].tone,
                      )}
                    >
                      <Icon className="size-3.5" />
                    </span>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">
                          {event.title}
                          {latest ? (
                            <span className="ml-2 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                              Latest
                            </span>
                          ) : null}
                        </p>
                        {event.summary ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {event.summary}
                          </p>
                        ) : null}
                      </div>
                      <time className="shrink-0 text-xs text-muted-foreground">
                        {timeLabel(event.at)}
                      </time>
                    </div>
                    {event.details.length > 0 ? (
                      <p className="mt-1.5 rounded-lg bg-muted/70 px-2.5 py-1.5 text-xs leading-relaxed text-foreground/90">
                        {event.details[0]}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
};

type RfqHistoryListProps = {
  items: Rfq[];
  loading: boolean;
  error: string | null;
};

export const RfqHistoryList = ({
  items,
  loading,
  error,
}: RfqHistoryListProps) => {
  const [openId, setOpenId] = useState<number | null>(null);
  const [latestById, setLatestById] = useState<Record<number, string>>({});

  if (loading) {
    return (
      <div className="flex flex-col gap-3 p-4">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-16 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <PageStatus error={error} />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p className="px-4 py-10 text-center text-sm text-muted-foreground">
        No RFQs in this view yet.
      </p>
    );
  }

  return (
    <ul className="flex flex-col">
      {items.map((rfq) => {
        const open = openId === rfq.id;
        const received = toReceivedDisplay(rfq) || "—";
        return (
          <li key={rfq.id} className="border-b border-border last:border-b-0">
            <button
              type="button"
              className={cn(
                "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors",
                open ? "bg-muted/40" : "hover:bg-muted/30",
              )}
              aria-expanded={open}
              onClick={() =>
                setOpenId((current) => (current === rfq.id ? null : rfq.id))
              }
            >
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold text-primary">
                    {rfq.internalId}
                  </span>
                  {clean(rfq.customer) ? (
                    <span className="text-sm text-foreground">
                      {rfq.customer}
                    </span>
                  ) : null}
                  <span
                    className={cn(
                      "whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium",
                      RFQ_STATUS_TONE[rfq.status] ?? "bg-muted text-foreground",
                    )}
                  >
                    {RFQ_STATUS_LABELS[rfq.status] ?? rfq.status}
                  </span>
                </span>
                <OverflowCell
                  className="mt-1 text-xs text-muted-foreground"
                  text={[
                    `RFQ ${dash(rfq.customerRfqNumber)}`,
                    `DOC ${dash(rfq.docNumber)}`,
                    received,
                    rfq.assignedUserName || "Unassigned",
                    RFQ_SOURCE_LABELS[rfq.source] ?? rfq.source,
                  ].join(" · ")}
                />
                {latestById[rfq.id] ? (
                  <OverflowCell
                    className="mt-0.5 text-xs font-medium text-foreground/80"
                    text={`Latest: ${latestById[rfq.id]}`}
                  />
                ) : null}
              </span>
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 text-muted-foreground transition-transform",
                  open && "rotate-180",
                )}
              />
            </button>
            {open ? (
              <div className="border-t border-border/70 bg-card">
                <RfqChangeTimeline
                  rfqId={rfq.id}
                  onLatest={(title) =>
                    setLatestById((current) =>
                      current[rfq.id] === title
                        ? current
                        : { ...current, [rfq.id]: title },
                    )
                  }
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
};
