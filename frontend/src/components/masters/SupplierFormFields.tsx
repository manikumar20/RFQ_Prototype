import type { Dispatch, SetStateAction } from "react";
import { Field } from "@/components/feedback/PageStatus";
import { ManufacturerSelect } from "@/components/masters/ManufacturerSelect";
import { MasterStatusSelect } from "@/components/masters/MasterStatusSelect";
import { CountrySelect } from "@/components/ui/country-select";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MASTER_STATUSES,
  SUPPLIER_APPROVAL_LABELS,
  SUPPLIER_APPROVAL_STATUSES,
  SUPPLIER_TYPE_LABELS,
  SUPPLIER_TYPES,
  type MasterStatus,
  type SupplierApprovalStatus,
  type SupplierType,
} from "@/constants/rfq";
import type { Manufacturer, SupplierInput } from "@/types/rfq";

export const emptySupplier = (): SupplierInput => ({
  name: "",
  supplierType: SUPPLIER_TYPES.LOCAL,
  country: "",
  region: "",
  isManufacturer: false,
  manufacturerId: null,
  website: "",
  email: "",
  status: MASTER_STATUSES.ACTIVE,
  approvalStatus: SUPPLIER_APPROVAL_STATUSES.PROVISIONAL,
});

const typeFromValue = (value: string): SupplierType =>
  value === SUPPLIER_TYPES.GLOBAL
    ? SUPPLIER_TYPES.GLOBAL
    : SUPPLIER_TYPES.LOCAL;

type SupplierFormFieldsProps = {
  form: SupplierInput;
  setForm: Dispatch<SetStateAction<SupplierInput>>;
  manufacturers: Manufacturer[];
  /** Hidden where a new supplier must be active and provisional (e.g. added from an RFQ). */
  showStatus?: boolean;
  /** Keeps field ids unique when several forms are on one page. */
  idPrefix?: string;
};

/** The supplier master fields, shared by the Suppliers page and the RFQ inline form. */
export const SupplierFormFields = ({
  form,
  setForm,
  manufacturers,
  showStatus = true,
  idPrefix = "",
}: SupplierFormFieldsProps) => {
  const id = (name: string) => `${idPrefix}${name}`;
  return (
    <>
      <Field id={id("supplierName")} label="Supplier Name" required>
        <Input
          id={id("supplierName")}
          required
          value={form.name}
          onChange={(event) =>
            setForm((current) => ({ ...current, name: event.target.value }))
          }
        />
      </Field>
      <Field id={id("supplierEmail")} label="Email">
        <Input
          id={id("supplierEmail")}
          type="email"
          value={form.email}
          onChange={(event) =>
            setForm((current) => ({ ...current, email: event.target.value }))
          }
        />
      </Field>
      <Field id={id("supplierType")} label="Supplier Type">
        <Select
          value={form.supplierType}
          onValueChange={(value) =>
            setForm((current) => ({
              ...current,
              supplierType: typeFromValue(value),
            }))
          }
        >
          <SelectTrigger id={id("supplierType")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SUPPLIER_TYPES.LOCAL}>
              {SUPPLIER_TYPE_LABELS.LOCAL}
            </SelectItem>
            <SelectItem value={SUPPLIER_TYPES.GLOBAL}>
              {SUPPLIER_TYPE_LABELS.GLOBAL}
            </SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field id={id("country")} label="Country">
        <CountrySelect
          id={id("country")}
          value={form.country}
          onChange={(country) =>
            setForm((current) => ({ ...current, country }))
          }
        />
      </Field>
      <Field id={id("region")} label="Region">
        <Input
          id={id("region")}
          value={form.region}
          onChange={(event) =>
            setForm((current) => ({ ...current, region: event.target.value }))
          }
        />
      </Field>
      <Field id={id("website")} label="Website">
        <Input
          id={id("website")}
          value={form.website}
          onChange={(event) =>
            setForm((current) => ({ ...current, website: event.target.value }))
          }
        />
      </Field>
      {showStatus ? (
        <Field id={id("approvalStatus")} label="Approval">
          <Select
            value={form.approvalStatus}
            onValueChange={(value) =>
              setForm((current) => ({
                ...current,
                approvalStatus: value as SupplierApprovalStatus,
              }))
            }
          >
            <SelectTrigger id={id("approvalStatus")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(SUPPLIER_APPROVAL_LABELS).map(
                ([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>
        </Field>
      ) : null}
      {showStatus ? (
        <Field id={id("status")} label="Status">
          <MasterStatusSelect
            id={id("status")}
            value={form.status}
            onChange={(status: MasterStatus) =>
              setForm((current) => ({ ...current, status }))
            }
          />
        </Field>
      ) : null}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          Is this supplier a manufacturer?
        </legend>
        <div className="flex h-9 items-center gap-6">
          {[
            { label: "Yes", value: true },
            { label: "No", value: false },
          ].map((option) => (
            <label
              key={option.label}
              className="flex cursor-pointer items-center gap-2 text-sm"
            >
              <input
                type="radio"
                name={id("isManufacturer")}
                className="size-4 accent-primary"
                checked={form.isManufacturer === option.value}
                onChange={() =>
                  setForm((current) => ({
                    ...current,
                    isManufacturer: option.value,
                    manufacturerId: option.value ? current.manufacturerId : null,
                  }))
                }
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>
      <Field id={id("manufacturerId")} label="Linked manufacturer">
        <ManufacturerSelect
          id={id("manufacturerId")}
          value={form.manufacturerId}
          manufacturers={manufacturers}
          onChange={(manufacturerId) =>
            setForm((current) => ({
              ...current,
              manufacturerId,
              isManufacturer:
                manufacturerId === null ? current.isManufacturer : true,
            }))
          }
          placeholder="Select manufacturer"
          noneLabel="None"
          radio
        />
      </Field>
    </>
  );
};
