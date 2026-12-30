import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageStatus } from "@/components/feedback/PageStatus";
import { closesIn, NEXT_ACTIONS, RFQ_STATUS_FILTERS, RFQ_STATUS_LABELS } from "@/constants/rfq";
import { rfqDetailPath } from "@/constants/paths";
import { errorMessage } from "@/lib/approvals";
import { formatTokenCost } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getDashboard } from "@/services/quoteService";
import type { Dashboard } from "@/types/quotes";

const Tile = ({ label, value, note }: { label: string; value: string; note: string }) => (
  <div className="rounded-lg border bg-card px-4 py-3">
    <p className="text-sm text-muted-foreground">{label}</p>
    <p className="text-2xl font-semibold tabular-nums">{value}</p>
    <p className="text-xs text-muted-foreground">{note}</p>
  </div>
);

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="rounded-lg border bg-card p-4" aria-label={title}>
    <h2 className="mb-3 font-semibold">{title}</h2>
    {children}
  </section>
);

/** One measure, so one colour; the number is always written out. */
const Bars = ({ rows }: { rows: { label: string; count: number }[] }) => {
  const most = Math.max(1, ...rows.map((row) => row.count));
  if (!rows.length) return <p className="text-muted-foreground">Nothing open.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li key={row.label} className="grid grid-cols-[10rem_1fr_2rem] items-center gap-2">
          <span className="truncate">{row.label}</span>
          <span className="h-3 rounded-r bg-primary" style={{ width: `${(row.count / most) * 100}%` }} />
          <span className="text-right tabular-nums">{row.count}</span>
        </li>
      ))}
    </ul>
  );
};

export const DashboardPage = () => {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getDashboard().then(setData).catch((err) => setError(errorMessage(err, "Unable to load the dashboard.")));
  }, []);
  if (!data) return <PageStatus loading={!error} error={error} />;

  const open = data.stages.reduce((sum, row) => sum + row.count, 0);
  const overdue = data.cases.filter((row) => row.overdue).length;
  const { sent, answered } = data.responses;
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-auto text-sm">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Open RFQs" value={String(open)} note="Not completed or closed" />
        <Tile label="Overdue" value={String(overdue)} note="Open after their closing date" />
        <Tile
          label="Intake to award"
          value={data.cycle.days === null ? "—" : `${data.cycle.days} days`}
          note={`Average of ${data.cycle.count} approved ${data.cycle.count === 1 ? "award" : "awards"}`}
        />
        <Tile
          label="Supplier response rate"
          value={sent ? `${Math.round((answered / sent) * 100)}%` : "—"}
          note={`${answered} of ${sent} enquiries answered`}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Open RFQs by stage">
          <Bars
            rows={RFQ_STATUS_FILTERS.flatMap((status) => {
              const count = data.stages.find((row) => row.status === status)?.count;
              return count ? [{ label: RFQ_STATUS_LABELS[status], count }] : [];
            })}
          />
        </Panel>
        <Panel title="Open RFQs by buyer">
          <Bars rows={data.buyers.map((row) => ({ label: row.name, count: row.count }))} />
        </Panel>
        <Panel title="AI cost by RFQ (USD)">
          {data.costs.length ? (
            <ul className="space-y-1.5">
              {data.costs.map((row) => (
                <li key={row.id} className="flex justify-between gap-2">
                  <Link className="text-primary hover:underline" to={rfqDetailPath(row.id)}>{row.internalId}</Link>
                  <span className="tabular-nums">{formatTokenCost(row.costUsd)} · {row.calls} {row.calls === 1 ? "call" : "calls"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">No AI calls yet.</p>
          )}
        </Panel>
      </div>
      <Panel title="Open RFQs, closing first">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem]">
            <thead>
              <tr className="text-left text-muted-foreground">
                {["RFQ", "Customer", "Stage", "Next action", "Closes", "Buyer"].map((label) => (
                  <th key={label} className="py-2 pr-4 font-medium">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.cases.map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="py-2 pr-4">
                    <Link className="font-medium text-primary hover:underline" to={rfqDetailPath(row.id)}>{row.internalId}</Link>
                  </td>
                  <td className="py-2 pr-4">{row.customer || "—"}</td>
                  <td className="py-2 pr-4">{RFQ_STATUS_LABELS[row.status]}</td>
                  <td className="py-2 pr-4">{NEXT_ACTIONS[row.status] || "—"}</td>
                  <td className={cn("py-2 pr-4", row.overdue && "font-medium text-destructive")}>{closesIn(row.closingDate)}</td>
                  <td className="py-2 pr-4">{row.buyer || "Not assigned"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};
