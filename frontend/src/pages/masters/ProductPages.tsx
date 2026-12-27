import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/feedback/PageStatus";
import { FormPage } from "@/components/layout/FormPage";
import { ListPage } from "@/components/layout/ListPage";
import { ManufacturerSelect } from "@/components/masters/ManufacturerSelect";
import {
  MasterListToolbar,
  useMasterListFilters,
} from "@/components/masters/MasterListToolbar";
import { MasterStatusSelect } from "@/components/masters/MasterStatusSelect";
import {
  ClickableRow,
  DataTable,
  TableCell,
  TableHead,
} from "@/components/table/DataTable";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PATHS, productDetailPath } from "@/constants/paths";
import {
  LOOKUP_PAGE_SIZE,
  MASTER_STATUS_LABELS,
  MASTER_STATUSES,
  type MasterStatus,
} from "@/constants/rfq";
import { ApiError } from "@/services/client";
import { listManufacturers } from "@/services/manufacturerService";
import {
  createProduct,
  deleteProduct,
  getProduct,
  listProducts,
  updateProduct,
} from "@/services/productService";
import { listSuppliers } from "@/services/supplierService";
import { dash } from "@/lib/format";
import { usePagedList } from "@/lib/usePagedList";
import type {
  Manufacturer,
  Product,
  ProductInput,
  Supplier,
} from "@/types/rfq";

type ManufacturerDraft = {
  key: string;
  manufacturerId: number;
  partNumber: string;
};

const newMakerRow = (): ManufacturerDraft => ({
  key: `maker-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
  manufacturerId: 0,
  partNumber: "",
});

const emptyProduct = (): ProductInput => ({
  partDescription: "",
  category: "",
  model: "",
  technicalSpecification: "",
  status: MASTER_STATUSES.ACTIVE,
  manufacturers: [],
  supplierIds: [],
});

export const ProductListPage = () => {
  const navigate = useNavigate();
  const { q, setQ, debouncedQ, country, setCountry, status, setStatus } =
    useMasterListFilters();
  const { items, total, page, pageSize, setPage, setPageSize, loading, error } =
    usePagedList<Product>({
      load: (nextPage, nextPageSize) =>
        listProducts({
          q: debouncedQ || undefined,
          country: country || undefined,
          status: status || undefined,
          page: nextPage,
          pageSize: nextPageSize,
        }),
      errorMessage: "Unable to load products.",
      resetDeps: [debouncedQ, country, status],
    });
  const filtered = Boolean(debouncedQ || country || status);

  return (
    <ListPage
      toolbar={
        <MasterListToolbar
          q={q}
          onQChange={setQ}
          searchPlaceholder="Search ID, manufacturer, part number, or product name"
          country={country}
          onCountryChange={setCountry}
          status={status}
          onStatusChange={setStatus}
          addTo={PATHS.PRODUCT_NEW}
          addLabel="Add Product"
        />
      }
      page={page}
      pageSize={pageSize}
      total={total}
      onPageChange={setPage}
      onPageSizeChange={setPageSize}
    >
      <DataTable
        columnCount={8}
        minWidthClass="min-w-[960px]"
        loading={loading}
        error={error}
        empty={filtered ? "No matching products." : "No products yet."}
        isEmpty={items.length === 0}
        headers={
          <>
            <TableHead>ID</TableHead>
            <TableHead>Product Name</TableHead>
            <TableHead>Manufacturer</TableHead>
            <TableHead>Part Number</TableHead>
            <TableHead>Category</TableHead>
            <TableHead>Manufacturers</TableHead>
            <TableHead>Suppliers</TableHead>
            <TableHead>Status</TableHead>
          </>
        }
      >
        {items.map((product) => (
          <ClickableRow
            key={product.id}
            onActivate={() => navigate(productDetailPath(product.id))}
          >
            <TableCell className="text-muted-foreground">
              {product.id}
            </TableCell>
            <TableCell className="font-medium text-primary">
              {dash(product.partDescription)}
            </TableCell>
            <TableCell>{dash(product.manufacturerName)}</TableCell>
            <TableCell>{dash(product.partNumber)}</TableCell>
            <TableCell>{dash(product.category)}</TableCell>
            <TableCell>{product.manufacturerCount}</TableCell>
            <TableCell>{product.supplierCount}</TableCell>
            <TableCell>
              {MASTER_STATUS_LABELS[product.status] ?? product.status}
            </TableCell>
          </ClickableRow>
        ))}
      </DataTable>
    </ListPage>
  );
};

export const ProductFormPage = () => {
  const { productId } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState<ProductInput>(emptyProduct);
  const [makers, setMakers] = useState<ManufacturerDraft[]>([newMakerRow()]);
  const [manufacturers, setManufacturers] = useState<Manufacturer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isEdit = Boolean(productId);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [manufacturerData, supplierData] = await Promise.all([
          listManufacturers({ pageSize: LOOKUP_PAGE_SIZE }),
          listSuppliers({ pageSize: LOOKUP_PAGE_SIZE }),
        ]);
        setManufacturers(manufacturerData.items);
        setSuppliers(supplierData.items);
        if (productId) {
          const product = await getProduct(productId);
          setForm({
            partDescription: product.partDescription,
            category: product.category,
            model: product.model,
            technicalSpecification: product.technicalSpecification,
            status: product.status,
            manufacturers: product.manufacturers.map((link) => ({
              manufacturerId: link.manufacturerId,
              partNumber: link.partNumber,
            })),
            supplierIds: product.suppliers.map((link) => link.supplierId),
          });
          setMakers(
            product.manufacturers.length > 0
              ? product.manufacturers.map((link, index) => ({
                  key: `saved-${link.manufacturerId}-${index}`,
                  manufacturerId: link.manufacturerId,
                  partNumber: link.partNumber,
                }))
              : [newMakerRow()],
          );
        }
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Unable to load product.",
        );
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [productId]);

  const onSubmit = async () => {
    const manufacturersPayload = makers
      .map((row) => ({
        manufacturerId: Number(row.manufacturerId),
        partNumber: row.partNumber.trim(),
      }))
      .filter(
        (row) =>
          Number.isInteger(row.manufacturerId) &&
          row.manufacturerId >= 1 &&
          row.partNumber,
      );
    if (manufacturersPayload.length === 0) {
      setError("Add at least one manufacturer with a part number.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const payload: ProductInput = {
        ...form,
        manufacturers: manufacturersPayload,
      };
      if (productId) {
        await updateProduct(productId, payload);
        toast.success("Product saved.");
      } else {
        await createProduct(payload);
        toast.success("Product created.");
        navigate(PATHS.PRODUCTS);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to save product.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onDelete = async () => {
    if (!productId) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteProduct(productId);
      toast.success("Product deleted.");
      navigate(PATHS.PRODUCTS);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to delete product.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const changeMaker = (key: string, patch: Partial<ManufacturerDraft>) => {
    setMakers((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  };

  const toggleSupplier = (supplierId: number, checked: boolean) => {
    setForm((current) => ({
      ...current,
      supplierIds: checked
        ? [...current.supplierIds, supplierId]
        : current.supplierIds.filter((id) => id !== supplierId),
    }));
  };

  return (
    <FormPage
      onSubmit={onSubmit}
      onDelete={isEdit ? onDelete : undefined}
      isEdit={isEdit}
      entityLabel="product"
      loading={loading}
      error={error}
      skeletonFields={6}
      submitting={submitting}
      deleting={deleting}
      actions={
        <Button type="submit" disabled={submitting || deleting}>
          {submitting ? "Saving…" : "Save"}
        </Button>
      }
    >
      <Field id="category" label="Category">
        <Input
          id="category"
          value={form.category}
          onChange={(event) =>
            setForm((current) => ({ ...current, category: event.target.value }))
          }
        />
      </Field>
      <Field id="model" label="Model">
        <Input
          id="model"
          value={form.model}
          onChange={(event) =>
            setForm((current) => ({ ...current, model: event.target.value }))
          }
        />
      </Field>
      <div className="md:col-span-2">
        <Field id="partDescription" label="Product Name">
          <Input
            id="partDescription"
            value={form.partDescription}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                partDescription: event.target.value,
              }))
            }
          />
        </Field>
      </div>
      <div className="md:col-span-2">
        <Field id="technicalSpecification" label="Technical Specification">
          <Textarea
            id="technicalSpecification"
            value={form.technicalSpecification}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                technicalSpecification: event.target.value,
              }))
            }
          />
        </Field>
      </div>
      <Field id="status" label="Status">
        <MasterStatusSelect
          id="status"
          value={form.status}
          onChange={(status: MasterStatus) =>
            setForm((current) => ({ ...current, status }))
          }
        />
      </Field>
      <div className="md:col-span-2 space-y-3">
        <p className="text-sm font-medium">Manufacturers</p>
        {makers.map((row) => {
          const usedIds = new Set(
            makers
              .filter((maker) => maker.key !== row.key && maker.manufacturerId)
              .map((maker) => maker.manufacturerId),
          );
          const options = manufacturers.filter(
            (manufacturer) =>
              !usedIds.has(manufacturer.id) ||
              manufacturer.id === row.manufacturerId,
          );
          return (
            <div
              key={row.key}
              className="grid gap-3 rounded-md border p-3 md:grid-cols-[1fr_1fr_auto]"
            >
              <Field id={`${row.key}-maker`} label="Manufacturer" required>
                <ManufacturerSelect
                  id={`${row.key}-maker`}
                  value={row.manufacturerId || null}
                  manufacturers={options}
                  onChange={(manufacturerId) =>
                    changeMaker(row.key, {
                      manufacturerId: manufacturerId ?? 0,
                    })
                  }
                />
              </Field>
              <Field id={`${row.key}-part`} label="Part number" required>
                <Input
                  id={`${row.key}-part`}
                  value={row.partNumber}
                  onChange={(event) =>
                    changeMaker(row.key, { partNumber: event.target.value })
                  }
                />
              </Field>
              <div className="flex items-end pb-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="bg-background text-destructive hover:bg-background hover:text-destructive"
                  aria-label="Remove manufacturer"
                  disabled={makers.length === 1}
                  onClick={() =>
                    setMakers((current) =>
                      current.filter((maker) => maker.key !== row.key),
                    )
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          );
        })}
        <Button
          type="button"
          variant="outline"
          onClick={() => setMakers((current) => [...current, newMakerRow()])}
        >
          Add manufacturer
        </Button>
      </div>
      <div className="md:col-span-2 space-y-3">
        <p className="text-sm font-medium">Suppliers</p>
        {suppliers.length === 0 ? (
          <p className="text-sm text-muted-foreground">No suppliers yet.</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {suppliers.map((supplier) => {
              const checked = form.supplierIds.includes(supplier.id);
              return (
                <li key={supplier.id}>
                  <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(next) =>
                        toggleSupplier(supplier.id, next)
                      }
                      aria-label={supplier.name}
                    />
                    <span className="truncate">{supplier.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </FormPage>
  );
};
