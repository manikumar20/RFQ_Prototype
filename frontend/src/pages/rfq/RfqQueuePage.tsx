import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PanelRightOpen } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/auth/useAuth";
import {
  PageActions,
  ToolbarControls,
  ToolbarGroup,
} from "@/components/feedback/PageStatus";
import { ListPage } from "@/components/layout/ListPage";
import { RfqActivityDrawer } from "@/components/rfq/RfqActivityDrawer";
import { RfqMailboxSettings } from "@/components/rfq/RfqMailboxSettings";
import {
  ClickableRow,
  DataTable,
  TableCell,
  TableHead,
} from "@/components/table/DataTable";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateRangePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  closesIn,
  NEXT_ACTIONS,
  RFQ_LIST_SORTS,
  RFQ_QUEUE_VIEWS,
  RFQ_SOURCE_LABELS,
  RFQ_STATUS_FILTERS,
  RFQ_STATUS_LABELS,
  RFQ_STATUS_TONE,
} from "@/constants/rfq";
import { PATHS, rfqDetailPath } from "@/constants/paths";
import { USER_ROLES } from "@/constants/roles";
import { ALL_FILTER_VALUE } from "@/constants/ui";
import { ApiError } from "@/services/client";
import { assignRfqs, listRfqs, type RfqListView } from "@/services/rfqService";
import { listAssignableUsers } from "@/services/usersService";
import type { User, Rfq } from "@/types/rfq";
import { toDateTimeDisplay, toReceivedDisplay } from "@/lib/dates";
import { dash, formatTokenCost, formatTokenUsage } from "@/lib/format";
import { cn } from "@/lib/utils";
import { OverflowCell } from "@/components/table/OverflowText";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { usePagedList } from "@/lib/usePagedList";

const lastActivityTime = (rfq: Rfq) => {
  const time = new Date(rfq.updatedAt || rfq.createdAt).getTime();
  return Number.isNaN(time) ? 0 : time;
};

const lineCountLabel = (rfq: Rfq) => {
  if (rfq.activeLineCount === undefined) return "—";
  return `${rfq.activeLineCount} ${rfq.activeLineCount === 1 ? "line" : "lines"}`;
};

type RfqQueuePageProps = {
  view: RfqListView;
};

export const RfqQueuePage = ({ view }: RfqQueuePageProps) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === USER_ROLES.SUPER_ADMIN;
  const showAllIncoming = view === RFQ_QUEUE_VIEWS.UNASSIGNED && isSuperAdmin;
  const listView = showAllIncoming ? RFQ_QUEUE_VIEWS.HISTORY : view;
  const [users, setUsers] = useState<User[]>([]);
  const [status, setStatus] = useState("");
  const [assignedUserId, setAssignedUserId] = useState("");
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [activityRfq, setActivityRfq] = useState<Rfq | null>(null);
  const closeActivity = useCallback(() => setActivityRfq(null), []);
  const canAssign = view === RFQ_QUEUE_VIEWS.UNASSIGNED;
  const showAssigneeFilter =
    view === RFQ_QUEUE_VIEWS.HISTORY || showAllIncoming;

  const { items, total, page, pageSize, setPage, setPageSize, loading, error } =
    usePagedList<Rfq>({
      load: (nextPage, nextPageSize) =>
        listRfqs({
          view: listView,
          status: status || undefined,
          assignedUserId: showAssigneeFilter ? assignedUserId : undefined,
          q: debouncedQ || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          sort:
            view === RFQ_QUEUE_VIEWS.HISTORY
              ? RFQ_LIST_SORTS.ACTIVITY
              : undefined,
          page: nextPage,
          pageSize: nextPageSize,
        }),
      errorMessage:
        "Unable to load RFQs. Backend list API is not available yet.",
      resetDeps: [
        view,
        listView,
        status,
        assignedUserId,
        debouncedQ,
        dateFrom,
        dateTo,
        reloadToken,
      ],
    });

  const sortedItems = useMemo(
    () =>
      view === RFQ_QUEUE_VIEWS.HISTORY
        ? [...items].sort(
            (a, b) => lastActivityTime(b) - lastActivityTime(a) || b.id - a.id,
          )
        : items,
    [items, view],
  );

  const assignableItems = items.filter((rfq) => !rfq.assignedUserId);
  const allSelected =
    assignableItems.length > 0 &&
    assignableItems.every((rfq) => selectedIds.includes(rfq.id));
  const someSelected = assignableItems.some((rfq) =>
    selectedIds.includes(rfq.id),
  );
  const columnCount =
    (canAssign ? 12 : 11) + (view === RFQ_QUEUE_VIEWS.HISTORY ? 3 : 0);

  useEffect(() => {
    setSelectedIds([]);
    setActivityRfq(null);
  }, [items]);

  useEffect(() => {
    if (!showAssigneeFilter && !canAssign) return;
    listAssignableUsers()
      .then((data) => setUsers(data.items))
      .catch(() => setUsers([]));
  }, [showAssigneeFilter, canAssign]);

  const toggleSelected = (rfqId: number, checked: boolean) => {
    setSelectedIds((current) => {
      if (checked) {
        return current.includes(rfqId) ? current : [...current, rfqId];
      }
      return current.filter((id) => id !== rfqId);
    });
  };

  const toggleAll = (checked: boolean) => {
    setSelectedIds(checked ? assignableItems.map((rfq) => rfq.id) : []);
  };

  const assignSelected = async (userId: number) => {
    if (selectedIds.length === 0) {
      toast.error("Select at least one RFQ.");
      return;
    }
    setAssigning(true);
    try {
      await assignRfqs(selectedIds, userId);
      toast.success(
        selectedIds.length === 1
          ? "RFQ assigned."
          : `${selectedIds.length} RFQs assigned.`,
      );
      setAssignOpen(false);
      setSelectedIds([]);
      setReloadToken((current) => current + 1);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to assign RFQs.",
      );
    } finally {
      setAssigning(false);
    }
  };

  return (
    <ListPage
      toolbar={
        <PageActions>
          <Input
            className="w-full sm:w-[22rem] sm:flex-none"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search Internal ID, RFQ No., or DOC No."
          />
          <ToolbarControls>
            <ToolbarGroup>
              <DateRangePicker
                id="receivedDate"
                from={dateFrom}
                to={dateTo}
                onChange={(range) => {
                  setDateFrom(range.from);
                  setDateTo(range.to);
                }}
                placeholder="Date"
                className="sm:w-[10.5rem] sm:shrink-0"
              />
              <Select
                value={status || ALL_FILTER_VALUE}
                onValueChange={(value) =>
                  setStatus(value === ALL_FILTER_VALUE ? "" : value)
                }
              >
                <SelectTrigger className="sm:w-[13rem]" aria-label="Status">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER_VALUE}>All statuses</SelectItem>
                  {RFQ_STATUS_FILTERS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {RFQ_STATUS_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {showAssigneeFilter ? (
                <Select
                  value={assignedUserId || ALL_FILTER_VALUE}
                  onValueChange={(value) =>
                    setAssignedUserId(value === ALL_FILTER_VALUE ? "" : value)
                  }
                >
                  <SelectTrigger className="sm:w-[11rem]" aria-label="Assigned user">
                    <SelectValue placeholder="All users" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_FILTER_VALUE}>All users</SelectItem>
                    {users.map((user) => (
                      <SelectItem key={user.id} value={String(user.id)}>
                        {user.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </ToolbarGroup>
            <ToolbarGroup>
              {view === RFQ_QUEUE_VIEWS.UNASSIGNED ? (
                <Button asChild>
                  <Link to={PATHS.RFQ_NEW}>Create RFQ</Link>
                </Button>
              ) : null}
              {canAssign ? (
                <Popover
                  open={assignOpen}
                  onOpenChange={(next) => {
                    if (next && selectedIds.length === 0) {
                      toast.error("Select at least one RFQ.");
                      return;
                    }
                    setAssignOpen(next);
                  }}
                >
                  <PopoverTrigger asChild>
                    <Button type="button">Add Assignee</Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-56 p-1">
                    {users.length === 0 ? (
                      <p className="px-2 py-3 text-sm text-muted-foreground">
                        No users to assign.
                      </p>
                    ) : (
                      users.map((user) => (
                        <button
                          key={user.id}
                          type="button"
                          className="flex w-full rounded-sm px-2 py-2 text-left text-sm hover:bg-accent"
                          disabled={assigning}
                          onClick={() => void assignSelected(user.id)}
                        >
                          {user.name}
                        </button>
                      ))
                    )}
                  </PopoverContent>
                </Popover>
              ) : null}
            </ToolbarGroup>
          </ToolbarControls>
        </PageActions>
      }
      page={page}
      pageSize={pageSize}
      total={total}
      onPageChange={setPage}
      onPageSizeChange={setPageSize}
    >
      <DataTable
        columnCount={columnCount}
        loading={loading}
        error={error}
        empty="No RFQs in this view yet."
        isEmpty={items.length === 0}
        headers={
          <>
            {canAssign ? (
              <TableHead className="w-10 font-normal">
                <Checkbox
                  aria-label="Select all RFQs"
                  checked={allSelected}
                  indeterminate={someSelected && !allSelected}
                  onCheckedChange={toggleAll}
                />
              </TableHead>
            ) : null}
            <TableHead>Internal ID</TableHead>
            <TableHead>RFQ No.</TableHead>
            <TableHead>DOC No.</TableHead>
            <TableHead>
              {view === RFQ_QUEUE_VIEWS.HISTORY
                ? "Last Updated"
                : "Date and Time"}
            </TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Next Action</TableHead>
            <TableHead>Closes</TableHead>
            <TableHead>Lines</TableHead>
            <TableHead>Assigned</TableHead>
            <TableHead>Email Sub</TableHead>
            <TableHead>Source</TableHead>
            {view === RFQ_QUEUE_VIEWS.HISTORY ? (
              <TableHead>Token Usage</TableHead>
            ) : null}
            {view === RFQ_QUEUE_VIEWS.HISTORY ? (
              <TableHead>Token Cost</TableHead>
            ) : null}
            {view === RFQ_QUEUE_VIEWS.HISTORY ? (
              <TableHead className="w-16" />
            ) : null}
          </>
        }
      >
        {sortedItems.map((rfq) => {
          const historyRow = view === RFQ_QUEUE_VIEWS.HISTORY;
          const open = historyRow && activityRfq?.id === rfq.id;
          return (
            <ClickableRow
              key={rfq.id}
              className={open ? "bg-primary/5" : undefined}
              onActivate={() => {
                if (historyRow) {
                  setActivityRfq(rfq);
                  return;
                }
                navigate(rfqDetailPath(rfq.id), { state: { from: view } });
              }}
            >
              {canAssign ? (
                <TableCell>
                  <Checkbox
                    aria-label={`Select ${rfq.internalId}`}
                    checked={selectedIds.includes(rfq.id)}
                    disabled={showAllIncoming && Boolean(rfq.assignedUserId)}
                    onCheckedChange={(checked) =>
                      toggleSelected(rfq.id, checked)
                    }
                  />
                </TableCell>
              ) : null}
              <TableCell className="font-medium text-primary">
                {rfq.internalId}
              </TableCell>
              <TableCell>{dash(rfq.customerRfqNumber)}</TableCell>
              <TableCell>{dash(rfq.docNumber)}</TableCell>
              <TableCell className="whitespace-nowrap">
                {(historyRow
                  ? toDateTimeDisplay(rfq.updatedAt || rfq.createdAt)
                  : toReceivedDisplay(rfq)) || "—"}
              </TableCell>
              <TableCell>
                <span
                  className={cn(
                    "inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
                    RFQ_STATUS_TONE[rfq.status] ?? "bg-muted text-foreground",
                  )}
                >
                  {RFQ_STATUS_LABELS[rfq.status] ?? rfq.status}
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {NEXT_ACTIONS[rfq.status] || "—"}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {NEXT_ACTIONS[rfq.status] ? closesIn(rfq.closingDate) : dash(rfq.closingDate)}
              </TableCell>
              <TableCell className="whitespace-nowrap tabular-nums">
                {lineCountLabel(rfq)}
                {rfq.inactiveLineCount ? (
                  <span className="text-muted-foreground">
                    {" "}
                    · {rfq.inactiveLineCount} inactive
                  </span>
                ) : null}
              </TableCell>
              <TableCell>{rfq.assignedUserName || "—"}</TableCell>
              <TableCell className="max-w-[18rem] text-muted-foreground">
                <OverflowCell text={dash(rfq.emailSubject)} />
              </TableCell>
              <TableCell>
                {RFQ_SOURCE_LABELS[rfq.source] ?? rfq.source}
              </TableCell>
              {historyRow ? (
                <TableCell className="whitespace-nowrap tabular-nums">
                  {formatTokenUsage(rfq.tokenUsage)}
                </TableCell>
              ) : null}
              {historyRow ? (
                <TableCell className="whitespace-nowrap tabular-nums">
                  {formatTokenCost(rfq.tokenCost)}
                </TableCell>
              ) : null}
              {historyRow ? (
                <TableCell className="text-right">
                  <button
                    type="button"
                    aria-label={`Show activity for ${rfq.internalId}`}
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      event.stopPropagation();
                      setActivityRfq(rfq);
                    }}
                    className={cn(
                      "inline-flex size-8 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                      open
                        ? "bg-primary text-primary-foreground"
                        : "bg-primary/10 text-primary hover:bg-primary/20",
                    )}
                  >
                    <PanelRightOpen className="size-4" />
                  </button>
                </TableCell>
              ) : null}
            </ClickableRow>
          );
        })}
      </DataTable>
      {view === RFQ_QUEUE_VIEWS.HISTORY ? (
        <RfqActivityDrawer rfq={activityRfq} onClose={closeActivity} />
      ) : null}
      {showAllIncoming ? (
        <RfqMailboxSettings
          onChecked={() => setReloadToken((current) => current + 1)}
        />
      ) : null}
    </ListPage>
  );
};
