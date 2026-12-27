import { FileSpreadsheet, Loader2, X } from "lucide-react";
import { StatusBadge } from "@/components/rfq/RfqPrimitives";
import { ENQUIRY_STATUS_LABELS } from "@/constants/rfq";
import { displayValue } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { EnquiryPreview } from "@/types/rfq";

type EnquiryPreviewDialogProps = {
  open: boolean;
  loading: boolean;
  previews: EnquiryPreview[];
  onClose: () => void;
};

export const EnquiryPreviewDialog = ({
  open,
  loading,
  previews,
  onClose,
}: EnquiryPreviewDialogProps) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/50"
        aria-label="Close preview"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="enquiry-preview-title"
        className="relative z-10 flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b px-6 py-4">
          <div>
            <h2
              id="enquiry-preview-title"
              className="text-xl font-semibold tracking-tight"
            >
              Enquiry preview
            </h2>
            <p className="text-sm text-muted-foreground">
              What each supplier receives. Customer details are never included.
            </p>
          </div>
          <button
            type="button"
            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close"
            onClick={onClose}
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-auto px-6 py-4">
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading preview…
            </p>
          ) : previews.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No enquiry packs to preview yet.
            </p>
          ) : (
            previews.map((preview) => (
              <div
                key={preview.enquiryId}
                className="overflow-hidden rounded-md border bg-card shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-sm font-medium">
                      {displayValue(preview.supplierName)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {preview.rows.length}{" "}
                      {preview.rows.length === 1 ? "item" : "items"}
                    </span>
                  </div>
                  <StatusBadge status={preview.status}>
                    {ENQUIRY_STATUS_LABELS[preview.status] ?? preview.status}
                  </StatusBadge>
                </div>
                {preview.attachment ? (
                  <p className="flex items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
                    <FileSpreadsheet className="size-4 shrink-0 text-primary" />
                    Excel attached. The email shows the first{" "}
                    {preview.fixedColumnCount} columns; shaded columns are only
                    in the attached Excel file.
                  </p>
                ) : null}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-sm font-bold text-foreground">
                        {preview.columns.map((column, index) => (
                          <th
                            key={column.key}
                            className={cn(
                              "whitespace-nowrap px-3 py-2",
                              preview.attachment &&
                                index >= preview.fixedColumnCount &&
                                "bg-muted/40 font-semibold text-muted-foreground",
                            )}
                          >
                            {column.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {preview.rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={Math.max(preview.columns.length, 1)}
                            className="px-3 py-2.5 text-sm text-muted-foreground"
                          >
                            No line items in this pack.
                          </td>
                        </tr>
                      ) : (
                        preview.rows.map((row, rowIndex) => (
                          <tr key={`${preview.enquiryId}-${rowIndex}`}>
                            {preview.columns.map((column, index) => (
                              <td
                                key={column.key}
                                className={cn(
                                  "max-w-[18rem] px-3 py-2.5 align-top break-words",
                                  preview.attachment &&
                                    index >= preview.fixedColumnCount &&
                                    "bg-muted/40 text-muted-foreground",
                                )}
                              >
                                {displayValue(String(row[index] ?? ""))}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
