import { useEffect, useState, type KeyboardEvent } from "react";
import { Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { PageStatus } from "@/components/feedback/PageStatus";
import {
  ManufacturerSelect,
  withSelectedManufacturers,
} from "@/components/masters/ManufacturerSelect";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/services/client";
import {
  getSupplierCapabilities,
  saveSupplierCapabilities,
} from "@/services/supplierService";
import type {
  Manufacturer,
  SupplierCapabilities,
  SupplierCapabilitiesInput,
} from "@/types/rfq";

type MakerRow = {
  key: string;
  manufacturerId: number;
  sparesAuthorized: boolean;
};

const newMakerRow = (): MakerRow => ({
  key: `maker-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
  manufacturerId: 0,
  sparesAuthorized: false,
});

const rowsFromCapabilities = (capabilities: SupplierCapabilities) =>
  capabilities.manufacturers.map((link, index) => ({
    key: `saved-${link.manufacturerId}-${index}`,
    manufacturerId: link.manufacturerId,
    sparesAuthorized: link.sparesAuthorized,
  }));

const savedMakersFromCapabilities = (capabilities: SupplierCapabilities) =>
  capabilities.manufacturers.map((link) => ({
    id: link.manufacturerId,
    name: link.manufacturerName,
  }));

const mergeCategories = (current: string[], raw: string) => {
  const next = [...current];
  raw
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .forEach((value) => {
      if (value && !next.includes(value)) next.push(value);
    });
  return next;
};

type SupplierMatchingSectionProps = {
  supplierId: string;
  manufacturers: Manufacturer[];
};

export const SupplierMatchingSection = ({
  supplierId,
  manufacturers,
}: SupplierMatchingSectionProps) => {
  const [rows, setRows] = useState<MakerRow[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryDraft, setCategoryDraft] = useState("");
  const [savedMakers, setSavedMakers] = useState<
    { id: number; name: string }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const capabilities = await getSupplierCapabilities(supplierId);
        if (cancelled) return;
        setRows(rowsFromCapabilities(capabilities));
        setCategories(capabilities.categories);
        setSavedMakers(savedMakersFromCapabilities(capabilities));
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Unable to load matching settings.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [supplierId]);

  const options = withSelectedManufacturers(manufacturers, savedMakers);

  const changeRow = (key: string, patch: Partial<MakerRow>) => {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  };

  const commitCategoryDraft = () => {
    if (!categoryDraft.trim()) return;
    setCategories((current) => mergeCategories(current, categoryDraft));
    setCategoryDraft("");
  };

  const onCategoryKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitCategoryDraft();
      return;
    }
    if (event.key === "Backspace" && !categoryDraft && categories.length) {
      setCategories((current) => current.slice(0, -1));
    }
  };

  const onSave = async () => {
    const payload: SupplierCapabilitiesInput = {
      manufacturers: rows
        .filter((row) => row.manufacturerId >= 1)
        .map((row) => ({
          manufacturerId: row.manufacturerId,
          sparesAuthorized: row.sparesAuthorized,
        })),
      categories: mergeCategories(categories, categoryDraft),
    };
    setSaving(true);
    setError(null);
    try {
      const saved = await saveSupplierCapabilities(supplierId, payload);
      setRows(rowsFromCapabilities(saved));
      setCategories(saved.categories);
      setSavedMakers(savedMakersFromCapabilities(saved));
      setCategoryDraft("");
      toast.success("Matching settings saved.");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to save matching settings.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 border-t pt-4 md:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Matching</p>
          <p className="text-xs text-muted-foreground">
            Supplier matching uses these to find suppliers for spare parts
            (authorised spares dealers of the equipment maker) and as a
            category fallback. Saved separately from the supplier details.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={loading || saving}
          onClick={() => void onSave()}
        >
          {saving ? "Saving…" : "Save matching"}
        </Button>
      </div>
      <PageStatus loading={loading} error={error} />
      {!loading ? (
        <>
          <div className="space-y-3">
            <p className="text-sm font-medium">
              Manufacturers this supplier sells
            </p>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No manufacturers yet.
              </p>
            ) : null}
            {rows.map((row) => {
              const usedIds = new Set(
                rows
                  .filter((other) => other.key !== row.key)
                  .map((other) => other.manufacturerId),
              );
              return (
                <div
                  key={row.key}
                  className="grid items-center gap-3 rounded-md border p-3 md:grid-cols-[1fr_auto_auto]"
                >
                  <ManufacturerSelect
                    id={`${row.key}-maker`}
                    value={row.manufacturerId || null}
                    manufacturers={options.filter(
                      (manufacturer) => !usedIds.has(manufacturer.id),
                    )}
                    onChange={(manufacturerId) =>
                      changeRow(row.key, {
                        manufacturerId: manufacturerId ?? 0,
                      })
                    }
                  />
                  <label className="flex items-center gap-2 text-sm whitespace-nowrap">
                    <Checkbox
                      checked={row.sparesAuthorized}
                      onCheckedChange={(checked) =>
                        changeRow(row.key, { sparesAuthorized: checked })
                      }
                      aria-label="Authorised spares dealer"
                    />
                    Authorised spares dealer
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="bg-background text-destructive hover:bg-background hover:text-destructive"
                    aria-label="Remove manufacturer"
                    onClick={() =>
                      setRows((current) =>
                        current.filter((other) => other.key !== row.key),
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              onClick={() => setRows((current) => [...current, newMakerRow()])}
            >
              Add manufacturer
            </Button>
          </div>
          <div className="space-y-2">
            <Label htmlFor="supplierCategories">Categories</Label>
            <div className="flex min-h-10 flex-wrap items-center gap-2 rounded-md border border-input bg-background px-3 py-2 focus-within:ring-2 focus-within:ring-ring">
              {categories.map((category) => (
                <span
                  key={category}
                  className="inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-xs font-medium"
                >
                  {category}
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground"
                    aria-label={`Remove ${category}`}
                    onClick={() =>
                      setCategories((current) =>
                        current.filter((value) => value !== category),
                      )
                    }
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <input
                id="supplierCategories"
                className="min-w-[12rem] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                placeholder="Type a category, press Enter or comma"
                value={categoryDraft}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value.includes(",")) {
                    setCategories((current) => mergeCategories(current, value));
                    setCategoryDraft("");
                    return;
                  }
                  setCategoryDraft(value);
                }}
                onKeyDown={onCategoryKeyDown}
                onBlur={commitCategoryDraft}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              For example VALVE, INSTRUMENT, CABLE.
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
};
