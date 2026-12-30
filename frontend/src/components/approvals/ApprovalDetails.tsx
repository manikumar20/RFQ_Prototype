import { StateBadge } from "@/components/ui/state-badge";
import { ELIGIBILITY_LABELS } from "@/constants/approvals";
import { toDateTimeDisplay } from "@/lib/dates";
import { money } from "@/lib/format";
import type { AwardPayload } from "@/types/quotes";
import type {
  ApprovalTask,
  EnquiryPayload,
  EnquiryTerms,
  ExceptionPayload,
  ShortlistPayload,
} from "@/types/approvals";

export const termsText = (terms: EnquiryTerms) =>
  [
    terms.deliveryTerms && `Delivery: ${terms.deliveryTerms}`,
    terms.paymentTerms && `Payment: ${terms.paymentTerms}`,
    terms.quoteValidityDays && `Quote valid for ${terms.quoteValidityDays} days`,
    terms.notes && `Notes: ${terms.notes}`,
  ].filter(Boolean) as string[];

const Shortlist = ({ lines }: ShortlistPayload) => (
  <ul className="divide-y rounded-md border">
    {lines.map((line) => (
      <li key={line.lineItemId} className="px-3 py-2">
        <p className="font-medium">
          {line.item} · {line.description}{" "}
          <span className="font-normal text-muted-foreground">
            {line.quantity} {line.unitOfMeasure}
          </span>
        </p>
        {line.suppliers.length === 0 ? (
          <p className="text-muted-foreground">No supplier chosen</p>
        ) : (
          line.suppliers.map((supplier) => (
            <div key={supplier.supplierId} className="mt-1 flex flex-wrap items-center gap-2">
              <span>{supplier.supplierName}</span>
              {supplier.result ? (
                <StateBadge state={supplier.result}>{ELIGIBILITY_LABELS[supplier.result]}</StateBadge>
              ) : null}
              {supplier.exceptionTaskId ? (
                <span className="text-xs">Exception approved</span>
              ) : null}
              {supplier.result !== "ELIGIBLE" ? (
                <span className="text-xs text-muted-foreground">{supplier.reasons.join(" ")}</span>
              ) : null}
            </div>
          ))
        )}
      </li>
    ))}
  </ul>
);

const Enquiry = ({ toEmail, deadline, terms, columns, rows }: EnquiryPayload) => (
  <div className="space-y-2">
    <p>
      To {toEmail} · Quote by {toDateTimeDisplay(deadline)}
    </p>
    {termsText(terms).map((line) => (
      <p key={line} className="text-muted-foreground">
        {line}
      </p>
    ))}
    <div className="max-h-64 overflow-auto rounded-md border">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b text-left">
            {columns.map((column, index) => (
              <th key={index} className="whitespace-nowrap px-2 py-1.5">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="px-2 py-1.5 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

const Exception = (payload: ExceptionPayload) => (
  <div className="space-y-1">
    <p>
      Line {payload.item} · {payload.description}
    </p>
    {payload.kind === "SUPPLIER" ? (
      <p>
        {payload.supplierName} is blocked: {(payload.blockedBecause ?? []).join(" ")}
      </p>
    ) : (
      <p>{payload.fieldLabel} is mandatory and empty.</p>
    )}
    <p className="text-muted-foreground">Reason given: {payload.justification}</p>
  </div>
);

const Award = ({ baseCurrency, total, allocations, notAwarded, rates }: AwardPayload) => (
  <div className="space-y-2">
    <ul className="divide-y rounded-md border">
      {allocations.map((row) => (
        <li key={row.lineItemId} className="px-3 py-2">
          <p className="font-medium">
            {row.item} · {row.description}{" "}
            <span className="font-normal text-muted-foreground">
              {row.quantity} {row.unit}
            </span>
          </p>
          <p>
            {row.supplierName}: {money(row.unitPrice)} {row.currency} each, landed cost {money(row.landedCost)}{" "}
            {baseCurrency}, {row.leadTimeDays === null ? "lead time not stated" : `${row.leadTimeDays} days`}, score{" "}
            {row.score}
          </p>
          {row.best ? (
            <p className="text-amber-800 dark:text-amber-200">
              Not the best score. {row.best.supplierName} scored {row.best.score} at {money(row.best.landedCost)}{" "}
              {baseCurrency}. Reason given: {row.reason}
            </p>
          ) : null}
          {row.exceptionTaskId ? <p className="text-xs">Blocked supplier, exception approved.</p> : null}
        </li>
      ))}
    </ul>
    {notAwarded.length ? (
      <p className="text-destructive">
        Not awarded, no usable offer: {notAwarded.map((row) => `${row.item} ${row.description}`).join(", ")}
      </p>
    ) : null}
    <p className="font-medium">
      Total: {money(total)} {baseCurrency}
    </p>
    {rates.length ? (
      <p className="text-xs text-muted-foreground">
        Rates used: {rates.map((row) => `1 ${row.currency} = ${row.rate} ${baseCurrency} (${row.rateDate}, ${row.source})`).join("; ")}
      </p>
    ) : null}
  </div>
);

/** Exactly what the approver agrees to. */
export const ApprovalDetails = ({ task }: { task: ApprovalTask }) => (
  <div className="text-sm">
    {task.scope === "SHORTLIST" ? (
      <Shortlist {...(task.payload as ShortlistPayload)} />
    ) : task.scope === "ENQUIRY" ? (
      <Enquiry {...(task.payload as unknown as EnquiryPayload)} />
    ) : task.scope === "EXCEPTION" ? (
      <Exception {...(task.payload as unknown as ExceptionPayload)} />
    ) : task.scope === "AWARD" ? (
      <Award {...(task.payload as unknown as AwardPayload)} />
    ) : null}
  </div>
);
