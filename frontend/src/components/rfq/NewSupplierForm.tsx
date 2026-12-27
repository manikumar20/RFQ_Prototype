import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  SupplierFormFields,
  emptySupplier,
} from "@/components/masters/SupplierFormFields";
import { Button } from "@/components/ui/button";
import { LOOKUP_PAGE_SIZE } from "@/constants/rfq";
import { listManufacturers } from "@/services/manufacturerService";
import type { Manufacturer, SupplierInput } from "@/types/rfq";

/** Value of the "New supplier" option in a line's Add supplier dropdown. */
export const NEW_SUPPLIER_OPTION = "__new__";

type NewSupplierFormProps = {
  /** Keeps field ids unique per line. */
  idPrefix: string;
  /** The line's catalogue product, if matched; the new supplier is linked to it. */
  productName: string | null;
  creating: boolean;
  onCreate: (input: SupplierInput) => void;
  onCancel: () => void;
};

/**
 * Inline supplier form under a line's Add supplier dropdown. The supplier is
 * created active, ticked on the line and linked to the line's product.
 */
export const NewSupplierForm = ({
  idPrefix,
  productName,
  creating,
  onCreate,
  onCancel,
}: NewSupplierFormProps) => {
  const [form, setForm] = useState<SupplierInput>(emptySupplier);
  const [manufacturers, setManufacturers] = useState<Manufacturer[]>([]);

  useEffect(() => {
    listManufacturers({ pageSize: LOOKUP_PAGE_SIZE })
      .then((data) => setManufacturers(data.items))
      .catch(() => setManufacturers([]));
  }, []);

  return (
    <div className="mt-3 space-y-4 rounded-md border bg-background p-4 md:max-w-3xl">
      <div>
        <p className="text-sm font-medium">New supplier</p>
        <p className="text-xs text-muted-foreground">
          {productName
            ? `It is added to this item and to the suppliers of ${productName}.`
            : "It is added to this item."}
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <SupplierFormFields
          form={form}
          setForm={setForm}
          manufacturers={manufacturers}
          showStatus={false}
          idPrefix={`${idPrefix}-new-supplier-`}
        />
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          disabled={creating || !form.name.trim()}
          onClick={() => onCreate(form)}
        >
          {creating ? <Loader2 className="animate-spin" /> : null}
          {creating ? "Creating…" : "Create and add"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={creating}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
};
