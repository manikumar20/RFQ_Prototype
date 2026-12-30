import { useEffect, useRef, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Field, PageStatus } from "@/components/feedback/PageStatus";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { dash } from "@/lib/format";
import { ApiError } from "@/services/client";
import {
  deleteCertificate,
  downloadCertificateDocument,
  listCertificates,
  listRestrictions,
  saveCertificate,
  saveRestrictions,
  uploadCertificateDocument,
} from "@/services/supplierService";
import type {
  SupplierCertificate,
  SupplierCertificateInput,
  SupplierRestriction,
} from "@/types/rfq";

const emptyCertificate = (): SupplierCertificateInput => ({
  type: "",
  number: "",
  issuer: "",
  validFrom: null,
  expiryDate: null,
});

const CERTIFICATE_INPUTS = [
  { key: "type", label: "Certificate type", inputType: "text" },
  { key: "number", label: "Number", inputType: "text" },
  { key: "issuer", label: "Issuer", inputType: "text" },
  { key: "validFrom", label: "Valid from", inputType: "date" },
  { key: "expiryDate", label: "Expiry date", inputType: "date" },
] as const;

const DOCUMENT_TYPES = ".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.tif,.tiff,.webp";

const RESTRICTION_LABELS = { CATEGORY: "Category", REGION: "Region" } as const;

/** Certificates and restrictions. Each is saved on its own, not with the supplier form. */
export const SupplierComplianceSection = ({
  supplierId,
}: {
  supplierId: string;
}) => {
  const [certificates, setCertificates] = useState<SupplierCertificate[]>([]);
  const [restrictions, setRestrictions] = useState<SupplierRestriction[]>([]);
  /** Certificate being added (id null) or changed. */
  const [draft, setDraft] = useState<{
    id: number | null;
    values: SupplierCertificateInput;
  } | null>(null);
  const [toDelete, setToDelete] = useState<SupplierCertificate | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadForRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listCertificates(supplierId), listRestrictions(supplierId)])
      .then(([loadedCertificates, loadedRestrictions]) => {
        if (cancelled) return;
        setCertificates(loadedCertificates);
        setRestrictions(loadedRestrictions);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(
          err instanceof ApiError ? err.message : "Unable to load certificates.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [supplierId]);

  const run = async (action: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await action();
      if (done) toast.success(done);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "The change was not saved.");
    } finally {
      setBusy(false);
    }
  };
  const reloadCertificates = async () =>
    setCertificates(await listCertificates(supplierId));

  const onSaveCertificate = () => {
    if (!draft) return;
    void run(async () => {
      await saveCertificate(supplierId, draft.id, draft.values);
      setDraft(null);
      await reloadCertificates();
    }, "Certificate saved.");
  };

  const onFile = (file: File | undefined) => {
    const certificateId = uploadForRef.current;
    if (fileRef.current) fileRef.current.value = "";
    if (!file || certificateId === null) return;
    void run(async () => {
      await uploadCertificateDocument(supplierId, certificateId, file);
      await reloadCertificates();
    }, "Document uploaded.");
  };

  const changeRestriction = (index: number, patch: Partial<SupplierRestriction>) =>
    setRestrictions((current) =>
      current.map((row, at) => (at === index ? { ...row, ...patch } : row)),
    );

  if (loading || loadError) {
    return (
      <div className="border-t pt-4 md:col-span-2">
        <PageStatus loading={loading} error={loadError} />
      </div>
    );
  }

  return (
    <div className="space-y-6 border-t pt-4 md:col-span-2">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">Certificates</p>
            <p className="text-xs text-muted-foreground">
              Leave a date empty when it is not known.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={busy || draft !== null}
            onClick={() => setDraft({ id: null, values: emptyCertificate() })}
          >
            Add certificate
          </Button>
        </div>
        {draft ? (
          <div className="space-y-3 rounded-md border p-3">
            <div className="grid gap-3 md:grid-cols-3">
              {CERTIFICATE_INPUTS.map(({ key, label, inputType }) => (
                <Field key={key} id={`certificate-${key}`} label={label} required={key === "type"}>
                  <Input
                    id={`certificate-${key}`}
                    type={inputType}
                    value={draft.values[key] ?? ""}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        values: { ...draft.values, [key]: event.target.value },
                      })
                    }
                  />
                </Field>
              ))}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                disabled={busy || !draft.values.type.trim()}
                onClick={onSaveCertificate}
              >
                Save certificate
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setDraft(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept={DOCUMENT_TYPES}
          className="sr-only"
          tabIndex={-1}
          aria-label="Certificate document"
          onChange={(event) => onFile(event.target.files?.[0])}
        />
        {certificates.length === 0 ? (
          <p className="text-sm text-muted-foreground">No certificates yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b text-left font-bold">
                  {CERTIFICATE_INPUTS.map(({ key, label }) => (
                    <th key={key} className="px-3 py-2">
                      {label}
                    </th>
                  ))}
                  <th className="px-3 py-2">Document</th>
                  <th className="px-3 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {certificates.map((certificate) => {
                  const { id, documentName, ...values } = certificate;
                  const name = `${certificate.type} ${certificate.number}`.trim();
                  return (
                    <tr key={id}>
                      <td className="px-3 py-2 font-medium">{certificate.type}</td>
                      <td className="px-3 py-2">{dash(certificate.number)}</td>
                      <td className="px-3 py-2">{dash(certificate.issuer)}</td>
                      <td className="px-3 py-2 tabular-nums">{dash(certificate.validFrom)}</td>
                      <td className="px-3 py-2 tabular-nums">{certificate.expiryDate ?? "Not known"}</td>
                      <td className="px-3 py-2">
                        {documentName ? (
                          <button
                            type="button"
                            className="text-left text-primary underline-offset-4 hover:underline"
                            onClick={() =>
                              void run(
                                () => downloadCertificateDocument(supplierId, id, documentName),
                                "",
                              )
                            }
                          >
                            {documentName}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            aria-label={`Upload document for ${name}`}
                            title={documentName ? "Replace document" : "Upload document"}
                            onClick={() => {
                              uploadForRef.current = id;
                              fileRef.current?.click();
                            }}
                          >
                            <Upload />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy || draft !== null}
                            aria-label={`Edit ${name}`}
                            onClick={() => setDraft({ id, values })}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="text-destructive hover:text-destructive"
                            disabled={busy}
                            aria-label={`Delete ${name}`}
                            onClick={() => setToDelete(certificate)}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">Restrictions</p>
            <p className="text-xs text-muted-foreground">
              Product categories and delivery regions this supplier cannot supply.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(
                async () => setRestrictions(await saveRestrictions(supplierId, restrictions)),
                "Restrictions saved.",
              )
            }
          >
            Save restrictions
          </Button>
        </div>
        {restrictions.map((row, index) => (
          <div key={index} className="grid items-center gap-3 rounded-md border p-3 md:grid-cols-[10rem_1fr_1fr_auto]">
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              aria-label="Restriction type"
              value={row.type}
              onChange={(event) =>
                changeRestriction(index, {
                  type: event.target.value as SupplierRestriction["type"],
                })
              }
            >
              {Object.entries(RESTRICTION_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <Input
              aria-label="Restricted category or region"
              placeholder={row.type === "CATEGORY" ? "e.g. VALVE" : "e.g. Qatar"}
              value={row.value}
              onChange={(event) => changeRestriction(index, { value: event.target.value })}
            />
            <Input
              aria-label="Reason"
              placeholder="Reason"
              value={row.reason}
              onChange={(event) => changeRestriction(index, { reason: event.target.value })}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="text-destructive hover:text-destructive"
              aria-label="Remove restriction"
              onClick={() =>
                setRestrictions((current) => current.filter((_, at) => at !== index))
              }
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setRestrictions((current) => [
              ...current,
              { type: "CATEGORY", value: "", reason: "" },
            ])
          }
        >
          Add restriction
        </Button>
      </div>
      <ConfirmDialog
        open={toDelete !== null}
        title="Delete certificate?"
        description={`${toDelete?.type ?? ""} ${toDelete?.number ?? ""} and its document will be deleted.`}
        confirmLabel="Delete"
        destructive
        pending={busy}
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (!toDelete) return;
          void run(async () => {
            await deleteCertificate(supplierId, toDelete.id);
            setToDelete(null);
            await reloadCertificates();
          }, "Certificate deleted.");
        }}
      />
    </div>
  );
};
