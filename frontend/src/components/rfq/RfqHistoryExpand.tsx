import { useEffect, useMemo, useState } from "react";
import {
  Coins,
  FilePlus2,
  FileText,
  FileUp,
  Flag,
  ListChecks,
  Loader2,
  Mail,
  MailOpen,
  PencilLine,
  Rows3,
  ScanSearch,
  Send,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import {
  ENQUIRY_STATUSES,
  RFQ_ACTIVITY_EVENT_TYPES,
  RFQ_SOURCES,
  RFQ_SOURCE_LABELS,
  RFQ_STATUS_LABELS,
  RFQ_STATUS_TONE,
  RFQ_STATUSES,
  type RfqStatus,
} from "@/constants/rfq";
import { formatTokenCost, formatTokenUsage } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ApiError } from "@/services/client";
import { getRfq } from "@/services/rfqService";
import type { RfqDetail } from "@/types/rfq";

type ActivityKind =
  | "created"
  | "assignment"
  | "document"
  | "lines"
  | "enquiry"
  | "reply"
  | "matching"
  | "status"
  | "updated";

type Activity = {
  id: string;
  kind: ActivityKind;
  at: Date;
  title: string;
  detail?: string;
  untimed?: boolean;
  status?: { label: string; tone: string };
  updatedBy?: string;
  tokens?: { usage: number; cost: number | null };
};

const EVENT_TONE = {
  Uploaded: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  Extracted: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  Sent: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  Received: "bg-violet-500/15 text-violet-800 dark:text-violet-300",
};

const DAY_MS = 86_400_000;

/** A later updatedAt than the newest event gets its own "RFQ updated" entry. */
const UPDATED_EVENT_MIN_GAP_MS = 60_000;

const HIDDEN_STATUS_EVENTS = new Set<string>([
  RFQ_STATUSES.NEW,
  RFQ_STATUSES.UNASSIGNED,
  RFQ_STATUSES.ASSIGNED,
  RFQ_STATUSES.EXTRACTION,
  RFQ_STATUSES.REVIEW,
]);

const STATUS_EVENT_KIND: Partial<Record<string, ActivityKind>> = {
  SUPPLIER_IDENTIFICATION: "matching",
  SUPPLIER_ENQUIRY: "enquiry",
  WAITING_FOR_QUOTES: "enquiry",
};

const rfqStatus = (status: string) => ({
  label: RFQ_STATUS_LABELS[status as RfqStatus] ?? status,
  tone: RFQ_STATUS_TONE[status as RfqStatus] ?? "bg-muted text-foreground",
});

const KIND_ICON: Record<ActivityKind, LucideIcon> = {
  created: FilePlus2,
  assignment: UserCheck,
  document: FileUp,
  lines: ListChecks,
  enquiry: Send,
  reply: MailOpen,
  matching: ScanSearch,
  status: Flag,
  updated: PencilLine,
};

const KIND_ICON_TONE: Record<ActivityKind, string> = {
  created: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
  assignment: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
  document: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  lines: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  enquiry: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  reply: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  matching: "bg-teal-500/15 text-teal-700 dark:text-teal-300",
  status: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
  updated: "bg-rose-500/15 text-rose-600 dark:text-rose-300",
};

const toDate = (value: string | null | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const clean = (value: string | null | undefined) => value?.trim() ?? "";

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

const dayLabel = (date: Date) => {
  const today = new Date();
  const start = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((start(today) - start(date)) / DAY_MS);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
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

const push = (
  events: Activity[],
  event: Omit<Activity, "at">,
  value: string | null | undefined,
) => {
  const at = toDate(value);
  if (!at) return;
  events.push({ ...event, at });
};

const buildActivity = (rfq: RfqDetail): Activity[] => {
  const events: Activity[] = [];
  const lines = (rfq.lineItems ?? []).filter((line) => !line.isDraft);
  const documents = (rfq.documents ?? []).filter((doc) => !doc.isDraft);

  push(
    events,
    {
      id: "created",
      kind: "created",
      title: "RFQ created",
      status: rfqStatus(RFQ_STATUSES.NEW),
      updatedBy:
        clean(rfq.createdByName) ||
        (rfq.source === RFQ_SOURCES.EMAIL
          ? RFQ_SOURCE_LABELS[RFQ_SOURCES.EMAIL]
          : undefined),
    },
    rfq.createdAt,
  );

  if (clean(rfq.assignedUserName)) {
    push(
      events,
      {
        id: "assigned",
        kind: "assignment",
        title: `Assigned to ${rfq.assignedUserName}`,
        untimed: !rfq.assignedAt,
        status: rfqStatus(RFQ_STATUSES.ASSIGNED),
        updatedBy: clean(rfq.assignedByName) || undefined,
      },
      rfq.assignedAt || rfq.createdAt,
    );
  }

  const extractionTokens = new Map<number, { usage: number; cost: number }>();
  for (const entry of rfq.activityLog ?? []) {
    if (entry.eventType !==
      RFQ_ACTIVITY_EVENT_TYPES.DOCUMENT_EXTRACTION_COMPLETED) continue;
    if (entry.tokenUsage === null) continue;
    const documentId = Number(entry.data.documentId);
    if (!Number.isFinite(documentId)) continue;
    const total = extractionTokens.get(documentId) ?? { usage: 0, cost: 0 };
    total.usage += entry.tokenUsage;
    total.cost += entry.tokenCost ?? 0;
    extractionTokens.set(documentId, total);
  }

  for (const doc of documents) {
    push(
      events,
      {
        id: `doc-${doc.id}`,
        kind: "document",
        title: "Document uploaded",
        detail: doc.fileName,
        status: { label: "Uploaded", tone: EVENT_TONE.Uploaded },
        updatedBy: clean(doc.uploadedByName) || undefined,
      },
      doc.uploadedAt,
    );

    const extracted = lines.filter((line) => line.sourceDocumentId === doc.id);
    if (extracted.length === 0) continue;
    const extractedAt = Math.max(
      toDate(doc.uploadedAt)?.getTime() ?? 0,
      ...extracted.map((line) => toDate(line.createdAt)?.getTime() ?? 0),
    );
    push(
      events,
      {
        id: `doc-${doc.id}-lines`,
        kind: "lines",
        title: `${extracted.length} line item${extracted.length === 1 ? "" : "s"} extracted`,
        detail: doc.fileName,
        status: { label: "Extracted", tone: EVENT_TONE.Extracted },
        updatedBy: clean(doc.uploadedByName) || undefined,
        tokens: extractionTokens.get(doc.id),
      },
      extractedAt ? new Date(extractedAt).toISOString() : doc.uploadedAt,
    );
  }

  const looseByMinute = new Map<string, { at: string; count: number }>();
  for (const line of lines) {
    if (documents.some((doc) => doc.id === line.sourceDocumentId)) continue;
    const at = line.createdAt || rfq.createdAt;
    const key = at.slice(0, 16);
    const batch = looseByMinute.get(key) ?? { at, count: 0 };
    batch.count += 1;
    looseByMinute.set(key, batch);
  }
  for (const [key, batch] of looseByMinute) {
    push(
      events,
      {
        id: `lines-${key}`,
        kind: "lines",
        title: `${batch.count} line item${batch.count === 1 ? "" : "s"} added`,
      },
      batch.at,
    );
  }

  for (const enquiry of rfq.enquiries ?? []) {
    if (enquiry.status === ENQUIRY_STATUSES.SENT) {
      push(
        events,
        {
          id: `enquiry-${enquiry.id}`,
          kind: "enquiry",
          title: "Enquiry sent",
          detail: `To ${enquiry.supplierName}`,
          status: { label: "Sent", tone: EVENT_TONE.Sent },
        },
        enquiry.sentAt,
      );
    }
    for (const reply of enquiry.replies ?? []) {
      push(
        events,
        {
          id: `reply-${reply.id}`,
          kind: "reply",
          title: "Supplier replied",
          detail: `From ${enquiry.supplierName}`,
          status: { label: "Received", tone: EVENT_TONE.Received },
        },
        reply.receivedAt,
      );
    }
  }

  for (const [index, change] of (rfq.statusHistory ?? []).entries()) {
    if (HIDDEN_STATUS_EVENTS.has(change.status)) continue;
    const status = rfqStatus(change.status);
    push(
      events,
      {
        id: `status-${index}`,
        kind: STATUS_EVENT_KIND[change.status] ?? "status",
        title: `Moved to ${status.label}`,
        status,
      },
      change.changedAt,
    );
  }

  const updatedAt = toDate(rfq.updatedAt);
  const newestTimed = Math.max(
    0,
    ...events
      .filter((event) => !event.untimed)
      .map((event) => event.at.getTime()),
  );
  if (updatedAt && updatedAt.getTime() - newestTimed > UPDATED_EVENT_MIN_GAP_MS) {
    events.push({
      id: "updated",
      kind: "updated",
      title: "RFQ updated",
      status: rfqStatus(rfq.status),
      at: updatedAt,
    });
  }

  const assignee = clean(rfq.assignedUserName);
  if (assignee) {
    for (const event of events) {
      if (event.kind === "created" || event.kind === "assignment") continue;
      if (event.status && !event.updatedBy) event.updatedBy = assignee;
    }
  }

  const rank: Record<ActivityKind, number> = {
    updated: 7,
    reply: 6,
    enquiry: 5,
    matching: 4,
    status: 4,
    lines: 3,
    document: 2,
    assignment: 1,
    created: 0,
  };

  return events.sort(
    (a, b) => b.at.getTime() - a.at.getTime() || rank[b.kind] - rank[a.kind],
  );
};

export const RfqHistoryExpand = ({
  rfqId,
  fill = false,
}: {
  rfqId: number;
  fill?: boolean;
}) => {
  const [rfq, setRfq] = useState<RfqDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getRfq(String(rfqId))
      .then((detail) => {
        if (!cancelled) setRfq(detail);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof ApiError ? err.message : "Unable to load activity.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rfqId]);

  const groups = useMemo(() => {
    const events = rfq ? buildActivity(rfq) : [];
    const byDay = new Map<string, { label: string; items: Activity[] }>();
    for (const event of events) {
      const key = dayKey(event.at);
      const group = byDay.get(key) ?? { label: dayLabel(event.at), items: [] };
      group.items.push(event);
      byDay.set(key, group);
    }
    return [...byDay.values()];
  }, [rfq]);

  const summary = useMemo(() => {
    if (!rfq) return { counts: [], tokens: [] };
    const documents = (rfq.documents ?? []).filter(
      (doc) => !doc.isDraft,
    ).length;
    const lines = (rfq.lineItems ?? []).filter((line) => !line.isDraft).length;
    const enquiries = (rfq.enquiries ?? []).filter(
      (enquiry) => enquiry.status === ENQUIRY_STATUSES.SENT,
    ).length;
    return {
      counts: [
        { icon: FileText, label: "Documents", value: String(documents) },
        { icon: Rows3, label: "Line Items", value: String(lines) },
        { icon: Mail, label: "Enquiries", value: String(enquiries) },
      ],
      tokens: [
        {
          icon: null,
          label: "Token Usage",
          value: formatTokenUsage(rfq.tokenUsage),
        },
        {
          icon: Coins,
          label: "Token Cost",
          value: formatTokenCost(rfq.tokenCost),
        },
      ],
    };
  }, [rfq]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 px-6 py-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading activity
      </div>
    );
  }

  if (error) {
    return <p className="px-6 py-4 text-sm text-destructive">{error}</p>;
  }

  if (groups.length === 0) {
    return (
      <p className="px-6 py-4 text-sm text-muted-foreground">
        No activity recorded yet.
      </p>
    );
  }

  const current = rfq ? rfqStatus(rfq.status) : null;

  const renderStats = (
    items: { icon: LucideIcon | null; label: string; value: string }[],
  ) =>
    items.map(({ icon: Icon, label, value }) => (
      <span key={label} className="inline-flex items-center gap-1.5">
        {Icon ? <Icon className="size-3.5" /> : null}
        <span>
          {label}:{" "}
          <span className="font-semibold text-foreground">{value}</span>
        </span>
      </span>
    ));

  return (
    <div className="px-6 py-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
        {renderStats(summary.counts)}
        {current ? (
          <span
            className={cn(
              "ml-auto whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold",
              current.tone,
            )}
          >
            {current.label}
          </span>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
        {renderStats(summary.tokens)}
      </div>

      <div className={cn("mt-4", !fill && "max-h-[22rem] overflow-auto")}>
        {groups.map((group) => (
          <section key={group.label} className="mt-2 first:mt-0">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group.label}
            </p>
            <ol>
              {group.items.map((event, index) => {
                const Icon = KIND_ICON[event.kind];
                const last = index === group.items.length - 1;
                return (
                  <li key={event.id} className="flex gap-2.5">
                    <time className="w-9 shrink-0 pt-1.5 text-right text-[10px] leading-tight tabular-nums text-muted-foreground">
                      {event.untimed ? "—" : timeLabel(event.at)}
                    </time>
                    <div className="flex flex-col items-center">
                      <span
                        className={cn(
                          "relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full",
                          KIND_ICON_TONE[event.kind],
                        )}
                      >
                        <Icon className="size-3.5" />
                      </span>
                      {last ? null : (
                        <span aria-hidden className="w-px flex-1 bg-border" />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 items-start justify-between gap-3 pb-4 pt-0.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {event.title}
                        </p>
                        {event.detail ? (
                          <p className="truncate text-xs font-normal text-muted-foreground">
                            {event.detail}
                          </p>
                        ) : null}
                        {event.tokens ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            <span className="font-semibold text-foreground">
                              Tokens:
                            </span>{" "}
                            {formatTokenUsage(event.tokens.usage)}
                            <span className="ml-3 font-semibold text-foreground">
                              Cost:
                            </span>{" "}
                            {formatTokenCost(event.tokens.cost)}
                          </p>
                        ) : null}
                      </div>
                      {event.status ? (
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span
                            className={cn(
                              "whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium",
                              event.status.tone,
                            )}
                          >
                            {event.status.label}
                          </span>
                          {event.updatedBy ? (
                            <span className="text-[11px] text-muted-foreground">
                              Updated by {event.updatedBy}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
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
