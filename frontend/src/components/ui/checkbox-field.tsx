import { Checkbox } from "@/components/ui/checkbox";

type CheckboxFieldProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
};

export const CheckboxField = ({
  checked,
  onCheckedChange,
  label,
}: CheckboxFieldProps) => (
  <div className="flex items-center gap-2 self-end pb-2">
    <Checkbox
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={label}
    />
    <span className="text-sm">{label}</span>
  </div>
);
