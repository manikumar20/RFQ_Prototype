type CheckboxProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  indeterminate?: boolean;
  disabled?: boolean;
  "aria-label": string;
};

export const Checkbox = ({
  checked,
  onCheckedChange,
  indeterminate = false,
  disabled = false,
  ...props
}: CheckboxProps) => (
  <input
    type="checkbox"
    className="size-4 shrink-0 accent-primary disabled:opacity-50"
    checked={checked}
    disabled={disabled}
    aria-label={props["aria-label"]}
    ref={(node) => {
      if (node) node.indeterminate = indeterminate;
    }}
    onChange={(event) => onCheckedChange(event.target.checked)}
    onClick={(event) => event.stopPropagation()}
    onKeyDown={(event) => event.stopPropagation()}
  />
);
