import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MASTER_STATUSES } from "@/constants/rfq";
import type { Manufacturer } from "@/types/rfq";

const NO_MANUFACTURER = "none";

/** Keeps saved selections pickable when they are outside the loaded page of manufacturers. */
export const withSelectedManufacturers = (
  manufacturers: Manufacturer[],
  selected: { id: number; name: string }[],
): Manufacturer[] => {
  const known = new Set(manufacturers.map((manufacturer) => manufacturer.id));
  const missing: Manufacturer[] = [];
  selected.forEach(({ id, name }) => {
    if (!id || known.has(id)) return;
    known.add(id);
    missing.push({
      id,
      name,
      country: "",
      canSellDirectly: false,
      notes: "",
      status: MASTER_STATUSES.ACTIVE,
    });
  });
  return missing.length ? [...manufacturers, ...missing] : manufacturers;
};

type ManufacturerSelectProps = {
  id?: string;
  value: number | null;
  manufacturers: Manufacturer[];
  onChange: (manufacturerId: number | null) => void;
  placeholder?: string;
  noneLabel?: string;
  showId?: boolean;
  /** Radio circles on the options instead of a tick on the selected one. */
  radio?: boolean;
};

export const ManufacturerSelect = ({
  id,
  value,
  manufacturers,
  onChange,
  placeholder = "Select manufacturer",
  noneLabel = "Select manufacturer",
  showId = false,
  radio = false,
}: ManufacturerSelectProps) => (
  <Select
    value={value ? String(value) : NO_MANUFACTURER}
    onValueChange={(next) =>
      onChange(next === NO_MANUFACTURER ? null : Number(next))
    }
  >
    <SelectTrigger id={id}>
      <SelectValue placeholder={placeholder} />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value={NO_MANUFACTURER} indicator={radio ? "radio" : "check"}>
        {noneLabel}
      </SelectItem>
      {manufacturers.map((manufacturer) => (
        <SelectItem
          key={manufacturer.id}
          value={String(manufacturer.id)}
          indicator={radio ? "radio" : "check"}
        >
          {showId
            ? `${manufacturer.id} · ${manufacturer.name}`
            : manufacturer.name}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);
