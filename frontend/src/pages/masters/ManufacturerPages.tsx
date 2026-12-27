import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Field } from "@/components/feedback/PageStatus";
import { FormPage } from "@/components/layout/FormPage";
import { ListPage } from "@/components/layout/ListPage";
import {
  ManufacturerSelect,
  withSelectedManufacturers,
} from "@/components/masters/ManufacturerSelect";
import {
  MasterListToolbar,
  useMasterListFilters,
} from "@/components/masters/MasterListToolbar";
import { MasterStatusSelect } from "@/components/masters/MasterStatusSelect";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { CountrySelect } from "@/components/ui/country-select";
import { Input } from "@/components/ui/input";
import {
  ClickableRow,
  DataTable,
  TableCell,
  TableHead,
} from "@/components/table/DataTable";
import { Textarea } from "@/components/ui/textarea";
import { manufacturerDetailPath, PATHS } from "@/constants/paths";
import {
  LOOKUP_PAGE_SIZE,
  MASTER_STATUS_LABELS,
  MASTER_STATUSES,
  type MasterStatus,
} from "@/constants/rfq";
import { ApiError } from "@/services/client";
import {
  createManufacturer,
  deleteManufacturer,
  getManufacturer,
  listManufacturers,
  updateManufacturer,
} from "@/services/manufacturerService";
import { OverflowCell } from "@/components/table/OverflowText";
import { dash, yesNo } from "@/lib/format";
import { usePagedList } from "@/lib/usePagedList";
import type { Manufacturer, ManufacturerInput } from "@/types/rfq";

const emptyManufacturer = (): ManufacturerInput => ({
  name: "",
  country: "",
  canSellDirectly: false,
  notes: "",
  status: MASTER_STATUSES.ACTIVE,
  parentId: null,
});

export const ManufacturerListPage = () => {
  const navigate = useNavigate();
  const { q, setQ, debouncedQ, country, setCountry, status, setStatus } =
    useMasterListFilters();
  const { items, total, page, pageSize, setPage, setPageSize, loading, error } =
    usePagedList<Manufacturer>({
      load: (nextPage, nextPageSize) =>
        listManufacturers({
          q: debouncedQ || undefined,
          country: country || undefined,
          status: status || undefined,
          page: nextPage,
          pageSize: nextPageSize,
        }),
      errorMessage: "Unable to load manufacturers.",
      resetDeps: [debouncedQ, country, status],
    });
  const filtered = Boolean(debouncedQ || country || status);

  return (
    <ListPage
      toolbar={
        <MasterListToolbar
          q={q}
          onQChange={setQ}
          searchPlaceholder="Search ID or name"
          country={country}
          onCountryChange={setCountry}
          status={status}
          onStatusChange={setStatus}
          addTo={PATHS.MANUFACTURER_NEW}
          addLabel="Add Manufacturer"
        />
      }
      page={page}
      pageSize={pageSize}
      total={total}
      onPageChange={setPage}
      onPageSizeChange={setPageSize}
    >
      <DataTable
        columnCount={6}
        loading={loading}
        error={error}
        empty={
          filtered ? "No matching manufacturers." : "No manufacturers yet."
        }
        isEmpty={items.length === 0}
        headers={
          <>
            <TableHead>ID</TableHead>
            <TableHead>Manufacturer Name</TableHead>
            <TableHead>Country</TableHead>
            <TableHead>Can Sell Directly</TableHead>
            <TableHead>Notes</TableHead>
            <TableHead>Status</TableHead>
          </>
        }
      >
        {items.map((manufacturer) => (
          <ClickableRow
            key={manufacturer.id}
            onActivate={() => navigate(manufacturerDetailPath(manufacturer.id))}
          >
            <TableCell className="text-muted-foreground">
              {manufacturer.id}
            </TableCell>
            <TableCell>
              <span className="font-medium text-primary">
                {manufacturer.name}
              </span>
              {manufacturer.parentName ? (
                <p className="text-xs text-muted-foreground">
                  Grouped under {manufacturer.parentName}
                </p>
              ) : null}
            </TableCell>
            <TableCell>{dash(manufacturer.country)}</TableCell>
            <TableCell>{yesNo(manufacturer.canSellDirectly)}</TableCell>
            <TableCell className="max-w-[16rem]">
              <OverflowCell text={dash(manufacturer.notes)} />
            </TableCell>
            <TableCell>
              {MASTER_STATUS_LABELS[manufacturer.status] ?? manufacturer.status}
            </TableCell>
          </ClickableRow>
        ))}
      </DataTable>
    </ListPage>
  );
};

export const ManufacturerFormPage = () => {
  const { manufacturerId } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState<ManufacturerInput>(emptyManufacturer);
  const [manufacturers, setManufacturers] = useState<Manufacturer[]>([]);
  const [savedParent, setSavedParent] = useState<
    { id: number; name: string }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const isEdit = Boolean(manufacturerId);
  const parentOptions = withSelectedManufacturers(
    manufacturers.filter(
      (manufacturer) =>
        manufacturer.id !== Number(manufacturerId) && !manufacturer.parentId,
    ),
    savedParent,
  );

  useEffect(() => {
    const load = async () => {
      try {
        const manufacturerData = await listManufacturers({
          pageSize: LOOKUP_PAGE_SIZE,
        });
        setManufacturers(manufacturerData.items);
        if (manufacturerId) {
          const manufacturer = await getManufacturer(manufacturerId);
          setForm({
            name: manufacturer.name,
            country: manufacturer.country,
            canSellDirectly: manufacturer.canSellDirectly,
            notes: manufacturer.notes,
            status: manufacturer.status,
            parentId: manufacturer.parentId ?? null,
          });
          setSavedParent(
            manufacturer.parentId
              ? [
                  {
                    id: manufacturer.parentId,
                    name:
                      manufacturer.parentName ?? `#${manufacturer.parentId}`,
                  },
                ]
              : [],
          );
        }
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : "Unable to load manufacturer.",
        );
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [manufacturerId]);

  const onSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      if (manufacturerId) {
        await updateManufacturer(manufacturerId, form);
        toast.success("Manufacturer saved.");
      } else {
        await createManufacturer(form);
        toast.success("Manufacturer created.");
        navigate(PATHS.MANUFACTURERS);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to save manufacturer.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onDelete = async () => {
    if (!manufacturerId) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteManufacturer(manufacturerId);
      toast.success("Manufacturer deleted.");
      navigate(PATHS.MANUFACTURERS);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to delete manufacturer.",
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
      entityLabel="manufacturer"
      loading={loading}
      error={error}
      skeletonFields={4}
      submitting={submitting}
      deleting={deleting}
      actions={
        <Button type="submit" disabled={submitting || deleting}>
          {submitting ? "Saving…" : "Save"}
        </Button>
      }
    >
      <Field id="manufacturerName" label="Manufacturer Name" required>
        <Input
          id="manufacturerName"
          required
          value={form.name}
          onChange={(event) =>
            setForm((current) => ({ ...current, name: event.target.value }))
          }
        />
      </Field>
      <Field id="country" label="Country">
        <CountrySelect
          id="country"
          value={form.country}
          onChange={(country) =>
            setForm((current) => ({ ...current, country }))
          }
        />
      </Field>
      <Field id="status" label="Status">
        <MasterStatusSelect
          id="status"
          value={form.status}
          onChange={(status: MasterStatus) =>
            setForm((current) => ({ ...current, status }))
          }
        />
      </Field>
      <Field id="parentId" label="Group Under">
        <ManufacturerSelect
          id="parentId"
          value={form.parentId ?? null}
          manufacturers={parentOptions}
          onChange={(parentId) =>
            setForm((current) => ({ ...current, parentId }))
          }
          placeholder="Not grouped"
          noneLabel="Not grouped"
        />
        <p className="text-xs text-muted-foreground">
          Use for another spelling or a subsidiary of the same maker, e.g.
          SIEMENS AG, KARLSRUHE under Siemens. Groups are one level deep.
        </p>
      </Field>
      <CheckboxField
        checked={form.canSellDirectly}
        onCheckedChange={(checked) =>
          setForm((current) => ({ ...current, canSellDirectly: checked }))
        }
        label="Can Sell Directly"
      />
      <div className="md:col-span-2">
        <Field id="notes" label="Notes">
          <Textarea
            id="notes"
            value={form.notes}
            onChange={(event) =>
              setForm((current) => ({ ...current, notes: event.target.value }))
            }
          />
        </Field>
      </div>
    </FormPage>
  );
};
