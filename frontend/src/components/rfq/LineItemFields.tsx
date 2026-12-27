import { useEffect, useState, type ReactNode } from "react";
import { Check, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Field } from "@/components/feedback/PageStatus";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ITEM_SCOPE_LABELS, LINE_FIELD_LABELS } from "@/constants/rfq";
import {
  FIELD_DATA_TYPES,
  FIELD_REQUIRED_MODES,
  ITEM_SCOPE,
} from "@/constants/templates";
import {
  extraValueIsEmpty,
  formatExtraValue,
  ITEM_SCOPE_KEY,
  keyValueToText,
  listToText,
  parseKeyValueText,
  parseListText,
} from "@/lib/extraFields";
import { emptyManufacturer, lineFieldErrors } from "@/lib/rfqDraft";
import { cn } from "@/lib/utils";
import type { RfqLineItemInput } from "@/types/rfq";
import {
  ITEM_SCOPES,
  type ExtraFieldValue,
  type TemplateField,
} from "@/types/templates";

const NO_SCOPE = "none";

/** Keeps the typed text while the parent holds the parsed value. */
const ParsedTextInput = ({
  id,
  multiline,
  value,
  format,
  parse,
  placeholder,
  onChange,
}: {
  id: string;
  multiline: boolean;
  value: ExtraFieldValue | undefined;
  format: (value: ExtraFieldValue | undefined) => string;
  parse: (text: string) => ExtraFieldValue;
  placeholder: string;
  onChange: (value: ExtraFieldValue) => void;
}) => {
  const [text, setText] = useState(() => format(value));
  useEffect(() => {
    if (JSON.stringify(parse(text)) !== JSON.stringify(parse(format(value)))) {
      setText(format(value));
    }
  }, [value]);
  const update = (next: string) => {
    setText(next);
    onChange(parse(next));
  };
  return multiline ? (
    <Textarea
      id={id}
      className="bg-card"
      value={text}
      placeholder={placeholder}
      onChange={(event) => update(event.target.value)}
    />
  ) : (
    <Input
      id={id}
      className="bg-card"
      value={text}
      placeholder={placeholder}
      onChange={(event) => update(event.target.value)}
    />
  );
};

const fieldRequired = (field: TemplateField, scope: string) =>
  field.required === FIELD_REQUIRED_MODES.ALWAYS ||
  (field.required === FIELD_REQUIRED_MODES.SPARES &&
    (scope === ITEM_SCOPE.PART || scope === ITEM_SCOPE.PARTIAL));

const SectionTitle = ({ children }: { children: ReactNode }) => (
  <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
    {children}
  </h4>
);

/** One key / value row of the read view. */
const Item = ({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: ReactNode;
}) => (
  <div
    className={cn(
      "grid min-w-0 grid-cols-[10rem_minmax(0,1fr)] gap-x-3 border-b border-border/60 py-2",
      wide && "md:col-span-2",
    )}
  >
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="min-w-0 whitespace-pre-line break-words">{children}</dd>
  </div>
);

const Missing = () => (
  <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-300">
    <TriangleAlert className="size-3.5" />
    Missing
  </span>
);

const Empty = () => <span className="text-muted-foreground">—</span>;

type LineItemFieldsProps = {
  idPrefix: string;
  value: RfqLineItemInput;
  /** The RFQ template's optional fields (stored in extraFields). */
  extraFieldDefs?: TemplateField[];
  /** Required fields the server reports as empty (labels). */
  missingFields?: string[];
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  onChange: (value: RfqLineItemInput) => void;
};

export const LineItemFields = ({
  idPrefix,
  value,
  extraFieldDefs = [],
  missingFields = [],
  editing,
  onEditingChange,
  onChange,
}: LineItemFieldsProps) => {
  const set = (key: keyof RfqLineItemInput, next: string) =>
    onChange({ ...value, [key]: next });
  const setExtra = (key: string, next: ExtraFieldValue) =>
    onChange({
      ...value,
      extraFields: { ...(value.extraFields ?? {}), [key]: next },
    });
  const fieldId = (name: string) => `${idPrefix}-${name}`;
  const errors = lineFieldErrors(value);
  const scope = String(value.extraFields?.[ITEM_SCOPE_KEY] ?? "");
  const manufacturers = value.manufacturers ?? [];
  const filledManufacturers = manufacturers.filter(
    (option) => option.name.trim() || option.partNumber.trim(),
  );

  const setManufacturers = (next: RfqLineItemInput["manufacturers"] = []) =>
    onChange({
      ...value,
      manufacturers: next,
      manufacturer: next[0]?.name ?? "",
      partNumber: next[0]?.partNumber ?? "",
    });

  const text = (current: string, required = false) =>
    current.trim() ? current : required ? <Missing /> : <Empty />;

  // Read view: only extra fields with a value, plus required ones left empty.
  const shownExtraFields = extraFieldDefs.filter(
    (field) =>
      !extraValueIsEmpty(value.extraFields?.[field.key]) ||
      fieldRequired(field, scope),
  );

  // Line No., Product Name, Quantity, Unit of Measure and Currency are on the
  // row above, so the read view only shows the rest.
  const readView = (
    <dl className="grid gap-x-8 text-sm md:grid-cols-2">
      <Item label={LINE_FIELD_LABELS.DESCRIPTION}>
        {text(value.description, true)}
      </Item>
      <Item label={LINE_FIELD_LABELS.MANUFACTURERS}>
        {filledManufacturers.length ? (
          filledManufacturers
            .map((option) =>
              option.partNumber.trim()
                ? `${option.name.trim() || "—"} (${option.partNumber.trim()})`
                : option.name.trim(),
            )
            .join("\n")
        ) : missingFields.includes(LINE_FIELD_LABELS.MANUFACTURERS) ? (
          <Missing />
        ) : (
          <Empty />
        )}
      </Item>
      <Item label={LINE_FIELD_LABELS.TECHNICAL_SPECIFICATION} wide>
        {text(value.technicalSpecification)}
      </Item>

      {shownExtraFields.length ? (
        <>
          <div className="pt-4 md:col-span-2">
            <SectionTitle>Additional Details</SectionTitle>
          </div>
          {shownExtraFields.map((field) => {
            const current = value.extraFields?.[field.key];
            const isKeyValue = field.dataType === FIELD_DATA_TYPES.KEY_VALUE;
            return (
              <Item key={field.key} label={field.label} wide={isKeyValue}>
                {extraValueIsEmpty(current) ? (
                  <Missing />
                ) : isKeyValue ? (
                  keyValueToText(current)
                ) : (
                  formatExtraValue(current, field.key)
                )}
              </Item>
            );
          })}
        </>
      ) : null}
    </dl>
  );

  const renderExtraInput = (field: TemplateField) => {
    const id = fieldId(`extra-${field.key}`);
    const current = value.extraFields?.[field.key];
    if (field.key === ITEM_SCOPE_KEY) {
      return (
        <Select
          value={scope || NO_SCOPE}
          onValueChange={(next) =>
            setExtra(field.key, next === NO_SCOPE ? "" : next)
          }
        >
          <SelectTrigger id={id} className="bg-card">
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_SCOPE}>—</SelectItem>
            {ITEM_SCOPES.map((option) => (
              <SelectItem key={option} value={option}>
                {ITEM_SCOPE_LABELS[option]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }
    if (
      field.dataType === FIELD_DATA_TYPES.LIST ||
      field.dataType === FIELD_DATA_TYPES.MANUFACTURER_LIST
    ) {
      return (
        <ParsedTextInput
          id={id}
          multiline={false}
          value={current}
          format={listToText}
          parse={parseListText}
          placeholder="Separate values with ; or ,"
          onChange={(next) => setExtra(field.key, next)}
        />
      );
    }
    if (field.dataType === FIELD_DATA_TYPES.KEY_VALUE) {
      return (
        <ParsedTextInput
          id={id}
          multiline
          value={current}
          format={keyValueToText}
          parse={parseKeyValueText}
          placeholder="NAME: value (one per line)"
          onChange={(next) => setExtra(field.key, next)}
        />
      );
    }
    return (
      <Input
        id={id}
        className="bg-card"
        value={typeof current === "string" ? current : ""}
        onChange={(event) => setExtra(field.key, event.target.value)}
      />
    );
  };

  const editView = (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-6">
        <Field id={fieldId("item")} label={LINE_FIELD_LABELS.LINE_NO}>
          <Input
            id={fieldId("item")}
            className="bg-card"
            value={value.customerItemNumber}
            onChange={(event) => set("customerItemNumber", event.target.value)}
          />
        </Field>
        <Field
          id={fieldId("productName")}
          label={LINE_FIELD_LABELS.PRODUCT_NAME}
          className="md:col-span-3"
        >
          <Input
            id={fieldId("productName")}
            className="bg-card"
            value={value.productName}
            onChange={(event) => set("productName", event.target.value)}
          />
        </Field>
        <Field
          id={fieldId("quantity")}
          label={LINE_FIELD_LABELS.QUANTITY}
          required
          error={errors.quantity}
        >
          <Input
            id={fieldId("quantity")}
            className="bg-card tabular-nums"
            required
            aria-invalid={Boolean(errors.quantity)}
            aria-describedby={
              errors.quantity ? `${fieldId("quantity")}-error` : undefined
            }
            value={value.quantity}
            onChange={(event) => set("quantity", event.target.value)}
          />
        </Field>
        <Field id={fieldId("uom")} label={LINE_FIELD_LABELS.UOM}>
          <Input
            id={fieldId("uom")}
            className="bg-card"
            value={value.unitOfMeasure}
            onChange={(event) => set("unitOfMeasure", event.target.value)}
          />
        </Field>
        <Field
          id={fieldId("description")}
          label={LINE_FIELD_LABELS.DESCRIPTION}
          required
          error={errors.description}
          className="sm:col-span-2 md:col-span-5"
        >
          <Input
            id={fieldId("description")}
            className="bg-card"
            required
            aria-invalid={Boolean(errors.description)}
            aria-describedby={
              errors.description ? `${fieldId("description")}-error` : undefined
            }
            value={value.description}
            onChange={(event) => set("description", event.target.value)}
          />
        </Field>
        <Field id={fieldId("currency")} label={LINE_FIELD_LABELS.CURRENCY}>
          <Input
            id={fieldId("currency")}
            className="bg-card"
            value={value.currency}
            onChange={(event) => set("currency", event.target.value)}
          />
        </Field>
        <Field
          id={fieldId("spec")}
          label={LINE_FIELD_LABELS.TECHNICAL_SPECIFICATION}
          className="sm:col-span-2 md:col-span-6"
        >
          <Textarea
            id={fieldId("spec")}
            className="min-h-20 bg-card"
            value={value.technicalSpecification}
            onChange={(event) =>
              set("technicalSpecification", event.target.value)
            }
          />
        </Field>
      </div>

      {extraFieldDefs.length ? (
        <div>
          <SectionTitle>Additional Details</SectionTitle>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {extraFieldDefs.map((field) => (
              <Field
                key={field.key}
                id={fieldId(`extra-${field.key}`)}
                label={field.label}
                required={fieldRequired(field, scope)}
                className={
                  field.dataType === FIELD_DATA_TYPES.KEY_VALUE
                    ? "sm:col-span-2 md:col-span-3"
                    : undefined
                }
              >
                {renderExtraInput(field)}
              </Field>
            ))}
          </div>
        </div>
      ) : null}

      <div>
        <SectionTitle>{LINE_FIELD_LABELS.MANUFACTURERS}</SectionTitle>
        {manufacturers.length > 0 ? (
          <div className="mt-2 overflow-hidden rounded-md border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr className="text-left text-xs font-semibold text-muted-foreground">
                  <th className="px-3 py-2">
                    {LINE_FIELD_LABELS.MANUFACTURER}
                  </th>
                  <th className="px-3 py-2">{LINE_FIELD_LABELS.PART_NUMBER}</th>
                  <th className="w-12 px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {manufacturers.map((option, index) => (
                  <tr key={`${idPrefix}-maker-${index}`}>
                    <td className="px-3 py-1.5">
                      <Input
                        id={fieldId(`manufacturer-${index}`)}
                        className="h-9 bg-card"
                        aria-label={`${LINE_FIELD_LABELS.MANUFACTURER} ${index + 1}`}
                        value={option.name}
                        onChange={(event) => {
                          const next = [...manufacturers];
                          next[index] = { ...option, name: event.target.value };
                          setManufacturers(next);
                        }}
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <Input
                        id={fieldId(`part-${index}`)}
                        className="h-9 bg-card"
                        aria-label={`${LINE_FIELD_LABELS.PART_NUMBER} ${index + 1}`}
                        value={option.partNumber}
                        onChange={(event) => {
                          const next = [...manufacturers];
                          next[index] = {
                            ...option,
                            partNumber: event.target.value,
                          };
                          setManufacturers(next);
                        }}
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:bg-transparent hover:text-destructive"
                        aria-label={`Remove ${LINE_FIELD_LABELS.MANUFACTURER.toLowerCase()} ${index + 1}`}
                        onClick={() =>
                          setManufacturers(
                            manufacturers.filter(
                              (_entry, entryIndex) => entryIndex !== index,
                            ),
                          )
                        }
                      >
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() =>
            setManufacturers([...manufacturers, emptyManufacturer()])
          }
        >
          <Plus />
          Add {LINE_FIELD_LABELS.MANUFACTURER.toLowerCase()}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex items-start gap-4 px-4 py-4">
      <div className="min-w-0 flex-1">{editing ? editView : readView}</div>
      {editing ? (
        <Button
          type="button"
          size="sm"
          className="shrink-0"
          onClick={() => onEditingChange(false)}
        >
          <Check />
          Done
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-mt-1 shrink-0 text-primary hover:text-primary"
          title="Edit line item"
          onClick={() => onEditingChange(true)}
        >
          <Pencil />
          Edit
        </Button>
      )}
    </div>
  );
};
