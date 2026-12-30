import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { FormPage } from "@/components/layout/FormPage";
import { ListPage } from "@/components/layout/ListPage";
import {
  MasterListToolbar,
  useMasterListFilters,
} from "@/components/masters/MasterListToolbar";
import { CertificateImportDialog } from "@/components/masters/CertificateImportDialog";
import { SupplierComplianceSection } from "@/components/masters/SupplierComplianceSection";
import { SupplierMatchingSection } from "@/components/masters/SupplierMatchingSection";
import {
  SupplierFormFields,
  emptySupplier,
} from "@/components/masters/SupplierFormFields";
import {
  ClickableRow,
  DataTable,
  TableCell,
  TableHead,
} from "@/components/table/DataTable";
import { Button } from "@/components/ui/button";
import { PATHS, supplierDetailPath } from "@/constants/paths";
import {
  LOOKUP_PAGE_SIZE,
  MASTER_STATUS_LABELS,
  SUPPLIER_APPROVAL_LABELS,
} from "@/constants/rfq";
import { ApiError } from "@/services/client";
import { listManufacturers } from "@/services/manufacturerService";
import {
  createSupplier,
  deleteSupplier,
  getSupplier,
  listSuppliers,
  updateSupplier,
} from "@/services/supplierService";
import { OverflowCell } from "@/components/table/OverflowText";
import { dash, yesNo } from "@/lib/format";
import { usePagedList } from "@/lib/usePagedList";
import type { Manufacturer, Supplier, SupplierInput } from "@/types/rfq";

export const SupplierListPage = () => {
  const navigate = useNavigate();
  const { q, setQ, debouncedQ, country, setCountry, status, setStatus } =
    useMasterListFilters();
  const { items, total, page, pageSize, setPage, setPageSize, loading, error } =
    usePagedList<Supplier>({
      load: (nextPage, nextPageSize) =>
        listSuppliers({
          q: debouncedQ || undefined,
          country: country || undefined,
          status: status || undefined,
          page: nextPage,
          pageSize: nextPageSize,
        }),
      errorMessage: "Unable to load suppliers.",
      resetDeps: [debouncedQ, country, status],
    });
  const filtered = Boolean(debouncedQ || country || status);
  const [importOpen, setImportOpen] = useState(false);

  return (
    <ListPage
      toolbar={
        <MasterListToolbar
          extraAction={
            <Button
              type="button"
              variant="outline"
              onClick={() => setImportOpen(true)}
            >
              Import certificates
            </Button>
          }
          q={q}
          onQChange={setQ}
          searchPlaceholder="Search ID or name"
          country={country}
          onCountryChange={setCountry}
          status={status}
          onStatusChange={setStatus}
          addTo={PATHS.SUPPLIER_NEW}
          addLabel="Add Supplier"
        />
      }
      page={page}
      pageSize={pageSize}
      total={total}
      onPageChange={setPage}
      onPageSizeChange={setPageSize}
    >
      {importOpen ? (
        <CertificateImportDialog onClose={() => setImportOpen(false)} />
      ) : null}
      <DataTable
        columnCount={11}
        minWidthClass="min-w-[960px]"
        loading={loading}
        error={error}
        empty={filtered ? "No matching suppliers." : "No suppliers yet."}
        isEmpty={items.length === 0}
        headers={
          <>
            <TableHead>ID</TableHead>
            <TableHead>Supplier Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Supplier Type</TableHead>
            <TableHead>Country</TableHead>
            <TableHead>Region</TableHead>
            <TableHead>Manufacturer</TableHead>
            <TableHead>Manufacturer ID</TableHead>
            <TableHead>Website</TableHead>
            <TableHead>Approval</TableHead>
            <TableHead>Status</TableHead>
          </>
        }
      >
        {items.map((supplier) => (
          <ClickableRow
            key={supplier.id}
            onActivate={() => navigate(supplierDetailPath(supplier.id))}
          >
            <TableCell className="text-muted-foreground">
              {supplier.id}
            </TableCell>
            <TableCell className="font-medium text-primary">
              {supplier.name}
            </TableCell>
            <TableCell className="max-w-[12rem]">
              <OverflowCell text={dash(supplier.email)} />
            </TableCell>
            <TableCell>{supplier.supplierType}</TableCell>
            <TableCell>{dash(supplier.country)}</TableCell>
            <TableCell>{dash(supplier.region)}</TableCell>
            <TableCell>{yesNo(supplier.isManufacturer)}</TableCell>
            <TableCell>
              {supplier.manufacturerId
                ? `${supplier.manufacturerId}${
                    supplier.manufacturerName
                      ? ` · ${supplier.manufacturerName}`
                      : ""
                  }`
                : "—"}
            </TableCell>
            <TableCell className="max-w-[12rem]">
              <OverflowCell text={dash(supplier.website)} />
            </TableCell>
            <TableCell
              className={
                supplier.approvalStatus === "BLOCKED"
                  ? "font-medium text-destructive"
                  : undefined
              }
            >
              {SUPPLIER_APPROVAL_LABELS[supplier.approvalStatus]}
            </TableCell>
            <TableCell>
              {MASTER_STATUS_LABELS[supplier.status] ?? supplier.status}
            </TableCell>
          </ClickableRow>
        ))}
      </DataTable>
    </ListPage>
  );
};

export const SupplierFormPage = () => {
  const { supplierId } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState<SupplierInput>(emptySupplier);
  const [manufacturers, setManufacturers] = useState<Manufacturer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isEdit = Boolean(supplierId);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const manufacturerData = await listManufacturers({
          pageSize: LOOKUP_PAGE_SIZE,
        });
        setManufacturers(manufacturerData.items);
        if (supplierId) {
          const supplier = await getSupplier(supplierId);
          setForm({
            name: supplier.name,
            supplierType: supplier.supplierType,
            country: supplier.country,
            region: supplier.region,
            isManufacturer: supplier.isManufacturer,
            manufacturerId: supplier.manufacturerId,
            website: supplier.website,
            email: supplier.email ?? "",
            status: supplier.status,
            approvalStatus: supplier.approvalStatus,
          });
        }
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Unable to load supplier.",
        );
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [supplierId]);

  const onSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      if (supplierId) {
        await updateSupplier(supplierId, form);
        toast.success("Supplier saved.");
      } else {
        await createSupplier(form);
        toast.success("Supplier created.");
        navigate(PATHS.SUPPLIERS);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to save supplier.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onDelete = async () => {
    if (!supplierId) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteSupplier(supplierId);
      toast.success("Supplier deleted.");
      navigate(PATHS.SUPPLIERS);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to delete supplier.",
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <FormPage
      onSubmit={onSubmit}
      onDelete={isEdit ? onDelete : undefined}
      isEdit={isEdit}
      entityLabel="supplier"
      loading={loading}
      error={error}
      skeletonFields={8}
      submitting={submitting}
      deleting={deleting}
      actions={
        <Button type="submit" disabled={submitting || deleting}>
          {submitting ? "Saving…" : "Save"}
        </Button>
      }
    >
      <SupplierFormFields
        form={form}
        setForm={setForm}
        manufacturers={manufacturers}
      />
      {supplierId ? (
        <>
          <SupplierComplianceSection supplierId={supplierId} />
          <SupplierMatchingSection
            supplierId={supplierId}
            manufacturers={manufacturers}
          />
        </>
      ) : (
        <div className="space-y-1 border-t pt-4 md:col-span-2">
          <p className="text-sm font-semibold">Certificates and matching</p>
          <p className="text-sm text-muted-foreground">
            Certificates, restrictions and matching settings are available after
            the supplier is saved.
          </p>
        </div>
      )}
    </FormPage>
  );
};
