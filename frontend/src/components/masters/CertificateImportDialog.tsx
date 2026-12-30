import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PageStatus } from "@/components/feedback/PageStatus";
import { ApiError } from "@/services/client";
import { importCertificates } from "@/services/supplierService";
import type { CertificateImportReport } from "@/types/rfq";

const COLUMNS =
  "supplier_name,certificate_type,certificate_number,issuer,valid_from,expiry_date";

export const CertificateImportDialog = ({
  onClose,
}: {
  onClose: () => void;
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<CertificateImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const onImport = async () => {
    if (!file) return;
    setImporting(true);
    setError(null);
    setReport(null);
    try {
      setReport(await importCertificates(await file.text()));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to import the file.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        aria-label="Close import"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="certificate-import-title"
        className="relative z-10 max-h-full w-full max-w-lg space-y-4 overflow-auto rounded-xl border bg-card p-5 shadow-lg"
      >
        <h2 id="certificate-import-title" className="text-lg font-semibold">
          Import certificates
        </h2>
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>The first line of the CSV file must name these columns:</p>
          <code className="block break-all rounded bg-muted px-2 py-1 text-xs text-foreground">
            {COLUMNS}
          </code>
          <p>
            Dates are written YYYY-MM-DD. A certificate with the same supplier,
            type and number is updated, and empty cells keep what is stored.
          </p>
        </div>
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label="CSV file"
          className="block w-full text-sm"
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setReport(null);
          }}
        />
        <PageStatus error={error} />
        {report ? (
          <div className="space-y-2 text-sm" role="status">
            <p className="font-medium">
              {report.created} added, {report.updated} updated, {report.errors.length} not imported.
            </p>
            {report.errors.length ? (
              <ul className="max-h-48 space-y-1 overflow-auto rounded-md border p-2 text-destructive">
                {report.errors.map((row) => (
                  <li key={row.line}>
                    Line {row.line}: {row.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button type="button" disabled={!file || importing} onClick={() => void onImport()}>
            {importing ? "Importing…" : "Import"}
          </Button>
        </div>
      </div>
    </div>
  );
};
