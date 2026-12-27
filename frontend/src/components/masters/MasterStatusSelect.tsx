import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MASTER_STATUS_LABELS,
  MASTER_STATUSES,
  type MasterStatus,
} from "@/constants/rfq";

export const statusFromValue = (value: string): MasterStatus =>
  value === MASTER_STATUSES.INACTIVE
    ? MASTER_STATUSES.INACTIVE
    : MASTER_STATUSES.ACTIVE;

type MasterStatusSelectProps = {
  id?: string;
  value: MasterStatus;
  onChange: (value: MasterStatus) => void;
  disabled?: boolean;
};

export const MasterStatusSelect = ({
  id,
  value,
  onChange,
  disabled = false,
}: MasterStatusSelectProps) => (
  <Select
    value={value}
    onValueChange={(next) => onChange(statusFromValue(next))}
    disabled={disabled}
  >
    <SelectTrigger id={id}>
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value={MASTER_STATUSES.ACTIVE}>
        {MASTER_STATUS_LABELS.ACTIVE}
      </SelectItem>
      <SelectItem value={MASTER_STATUSES.INACTIVE}>
        {MASTER_STATUS_LABELS.INACTIVE}
      </SelectItem>
    </SelectContent>
  </Select>
);
