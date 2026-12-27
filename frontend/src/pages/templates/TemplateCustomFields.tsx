import { Fragment, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { TableHead } from "@/components/table/DataTable";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/services/client";
import {
  CUSTOM_FIELD_DESCRIPTION_MAX_LENGTH,
  CUSTOM_FIELD_KEY_MAX_LENGTH,
  CUSTOM_FIELD_LABEL_MAX_LENGTH,
  CUSTOM_MATCH_ROLES,
  FIELD_DATA_TYPES,
  FIELD_REQUIRED_MODES,
  FIELD_SUGGESTION_RETRY_DELAY_MS,
} from "@/constants/templates";
import { suggestTemplateFields } from "@/services/templateService";
import {
  CUSTOM_FIELD_PREFIX,
  type CustomFieldDataType,
  type CustomFieldDefinition,
  type CustomMatchRole,
  type FieldRequiredMode,
  type FieldSuggestions,
  type NewFieldSuggestion,
} from "@/types/templates";

export const REQUIRED_OPTIONS: { value: FieldRequiredMode; label: string }[] = [
  { value: FIELD_REQUIRED_MODES.NO, label: "Optional" },
  { value: FIELD_REQUIRED_MODES.ALWAYS, label: "Always" },
  {
    value: FIELD_REQUIRED_MODES.SPARES,
    label: "Only for spares (Part / Partial)",
  },
];

export const requiredFromValue = (value: string): FieldRequiredMode =>
  value === FIELD_REQUIRED_MODES.ALWAYS || value === FIELD_REQUIRED_MODES.SPARES
    ? value
    : FIELD_REQUIRED_MODES.NO;

const DATA_TYPE_OPTIONS: { value: CustomFieldDataType; label: string }[] = [
  { value: FIELD_DATA_TYPES.TEXT, label: "Text" },
  { value: FIELD_DATA_TYPES.NUMBER, label: "Number" },
  { value: FIELD_DATA_TYPES.DATE, label: "Date" },
  { value: FIELD_DATA_TYPES.LIST, label: "List" },
  { value: FIELD_DATA_TYPES.KEY_VALUE, label: "Name / value pairs" },
];

const MATCH_ROLE_OPTIONS: {
  value: CustomMatchRole;
  label: string;
  hint: string;
}[] = [
  {
    value: CUSTOM_MATCH_ROLES.NONE,
    label: "Not used",
    hint: "Extracted and shown only.",
  },
  {
    value: CUSTOM_MATCH_ROLES.CATEGORY,
    label: "Category",
    hint: "Finds suppliers by category, like Material Class.",
  },
  {
    value: CUSTOM_MATCH_ROLES.MAKER,
    label: "Maker",
    hint: "Finds suppliers that sell this maker.",
  },
  {
    value: CUSTOM_MATCH_ROLES.PARENT_OEM,
    label: "Equipment maker (spares)",
    hint: "Finds the OEM's spares suppliers on spare-part lines.",
  },
  {
    value: CUSTOM_MATCH_ROLES.DESCRIPTIVE,
    label: "Product detail",
    hint: "Helps the AI pick the right catalogue product.",
  },
];

const dataTypeLabel = (value: CustomFieldDataType) =>
  DATA_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value;

const matchRoleLabel = (value: CustomMatchRole) =>
  MATCH_ROLE_OPTIONS.find((option) => option.value === value)?.label ?? value;

/** A template-specific field on the form. key is empty until first save. */
export type CustomFieldRow = CustomFieldDefinition & {
  rowId: string;
  key: string;
  required: FieldRequiredMode;
  showToSupplier: boolean;
  sampleValue?: string;
};

let rowCounter = 0;
const nextRowId = () => {
  rowCounter += 1;
  return `custom-row-${rowCounter}`;
};

export const newCustomField = (
  patch: Partial<CustomFieldRow> = {},
): CustomFieldRow => ({
  rowId: nextRowId(),
  key: "",
  label: "",
  dataType: FIELD_DATA_TYPES.TEXT,
  description: "",
  matchRole: CUSTOM_MATCH_ROLES.NONE,
  required: FIELD_REQUIRED_MODES.NO,
  showToSupplier: true,
  ...patch,
});

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, CUSTOM_FIELD_KEY_MAX_LENGTH) || "field";

/** Gives new rows a unique custom_* key from their name; saved rows keep theirs. */
export const withCustomKeys = (rows: CustomFieldRow[]): CustomFieldRow[] => {
  const taken = new Set(rows.map((row) => row.key).filter(Boolean));
  return rows.map((row) => {
    if (row.key) return row;
    const base = `${CUSTOM_FIELD_PREFIX}${slug(row.label)}`;
    let key = base;
    for (let index = 2; taken.has(key); index += 1) key = `${base}_${index}`;
    taken.add(key);
    return { ...row, key };
  });
};

export const customFieldSignature = (rows: CustomFieldRow[]) =>
  rows.map((row) => [
    row.key,
    row.label.trim(),
    row.dataType,
    row.description.trim(),
    row.matchRole,
    row.required,
    row.showToSupplier,
  ]);

/** Labels for every field data type, catalogue and template-specific. */
export const FIELD_TYPE_LABELS: Record<string, string> = {
  TEXT: "Text",
  NUMBER: "Number",
  DATE: "Date",
  CODE: "Code",
  ENUM: "Choice",
  LIST: "List",
  KEY_VALUE: "Name / value pairs",
  MANUFACTURER_LIST: "Makers with part numbers",
};

/** Chevron that opens a field row's details. */
export const ExpandToggle = ({
  open,
  label,
  onToggle,
}: {
  open: boolean;
  label: string;
  onToggle: () => void;
}) => (
  <Button
    type="button"
    variant="ghost"
    size="icon"
    className="size-7 shrink-0 text-muted-foreground hover:bg-transparent"
    aria-expanded={open}
    aria-label={open ? `Hide ${label} details` : `Show ${label} details`}
    onClick={onToggle}
  >
    {open ? <ChevronDown /> : <ChevronRight />}
  </Button>
);

/** Rows whose details are open, keyed by row id. */
export const useOpenRows = () => {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return { isOpen: (id: string) => open.has(id), toggle };
};

/** Panel under an expanded field row. */
const DETAILS_PANEL = "rounded-md bg-muted/40 px-4 py-3";

const DETAILS_HEADING = "text-xs font-medium text-muted-foreground";

/** What a catalogue field holds, how matching uses it and who sees it. */
export const FieldDetails = ({
  description,
  type,
  matching,
  shareable,
}: {
  description: string;
  type: string;
  matching: string;
  shareable: boolean;
}) => (
  <div className={DETAILS_PANEL}>
    <p className="text-sm leading-relaxed">{description}</p>
    <dl className="mt-3 grid grid-cols-[6rem_1fr] gap-x-4 gap-y-1.5 border-t pt-3 text-xs">
      <dt className={DETAILS_HEADING}>Type</dt>
      <dd>{type}</dd>
      <dt className={DETAILS_HEADING}>Matching</dt>
      <dd>{matching}</dd>
      <dt className={DETAILS_HEADING}>Suppliers</dt>
      <dd>
        {shareable
          ? "Can be shown to suppliers."
          : "Never sent; identifies the customer."}
      </dd>
    </dl>
  </div>
);

type CustomFieldsTableProps = {
  rows: CustomFieldRow[];
  onChange: (rowId: string, patch: Partial<CustomFieldRow>) => void;
  onRemove: (rowId: string) => void;
};

/** Fields added from document suggestions; only this template uses them. */
export const CustomFieldsTable = ({
  rows,
  onChange,
  onRemove,
}: CustomFieldsTableProps) => {
  const { isOpen, toggle } = useOpenRows();
  if (rows.length === 0) return null;
  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-medium">Template-specific fields</p>
        <p className="text-xs text-muted-foreground">
          Added from document suggestions; only this template uses them. Expand
          a field to edit its type, matching and AI instruction.
        </p>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-muted">
            <tr>
              <TableHead>Field</TableHead>
              <TableHead className="w-[17rem]">Required</TableHead>
              <TableHead className="w-[15rem]">Show to Supplier</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Remove</span>
              </TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Details</span>
              </TableHead>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const open = isOpen(row.rowId);
              const name = row.label || "field";
              const role = MATCH_ROLE_OPTIONS.find(
                (option) => option.value === row.matchRole,
              );
              return (
                <Fragment key={row.rowId}>
                  <tr className="border-t border-border align-middle">
                    <td className="px-4 py-2">
                      <Input
                        value={row.label}
                        placeholder="Field name"
                        aria-label="Field name"
                        aria-invalid={!row.label.trim()}
                        maxLength={CUSTOM_FIELD_LABEL_MAX_LENGTH}
                        className="h-9"
                        onChange={(event) =>
                          onChange(row.rowId, { label: event.target.value })
                        }
                      />
                    </td>
                    <td className="px-4 py-2">
                      <Select
                        value={row.required}
                        onValueChange={(value) =>
                          onChange(row.rowId, {
                            required: requiredFromValue(value),
                          })
                        }
                      >
                        <SelectTrigger
                          className="h-9"
                          aria-label={`${name} required`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {REQUIRED_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-2">
                      <label className="flex items-center gap-2">
                        <Checkbox
                          checked={row.showToSupplier}
                          onCheckedChange={(checked) =>
                            onChange(row.rowId, { showToSupplier: checked })
                          }
                          aria-label={`Show ${name} to supplier`}
                        />
                        Show
                      </label>
                    </td>
                    <td className="px-2 py-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:bg-transparent hover:text-destructive"
                        aria-label={`Remove ${name}`}
                        onClick={() => onRemove(row.rowId)}
                      >
                        <Trash2 />
                      </Button>
                    </td>
                    <td className="px-2 py-2 text-right">
                      <ExpandToggle
                        open={open}
                        label={name}
                        onToggle={() => toggle(row.rowId)}
                      />
                    </td>
                  </tr>
                  {open ? (
                    <tr>
                      <td colSpan={5} className="px-4 pb-4 pt-1">
                        <div className={`grid gap-3 md:grid-cols-2 ${DETAILS_PANEL}`}>
                          <div className="space-y-1">
                            <p className={DETAILS_HEADING}>Type</p>
                            <Select
                              value={row.dataType}
                              onValueChange={(value) =>
                                onChange(row.rowId, {
                                  dataType: value as CustomFieldDataType,
                                })
                              }
                            >
                              <SelectTrigger className="h-9" aria-label="Field type">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {DATA_TYPE_OPTIONS.map((option) => (
                                  <SelectItem key={option.value} value={option.value}>
                                    {option.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <p className={DETAILS_HEADING}>Use in matching</p>
                            <Select
                              value={row.matchRole}
                              onValueChange={(value) =>
                                onChange(row.rowId, {
                                  matchRole: value as CustomMatchRole,
                                })
                              }
                            >
                              <SelectTrigger className="h-9" aria-label="Use in matching">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {MATCH_ROLE_OPTIONS.map((option) => (
                                  <SelectItem key={option.value} value={option.value}>
                                    {option.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {role ? (
                              <p className="text-xs text-muted-foreground">
                                {role.hint}
                              </p>
                            ) : null}
                          </div>
                          <div className="space-y-1 md:col-span-2">
                            <p className={DETAILS_HEADING}>AI instruction</p>
                            <Textarea
                              value={row.description}
                              placeholder="Where the AI finds this value, e.g. Valve body pressure rating from the BODY RATING line."
                              aria-label={`${name} instruction`}
                              maxLength={CUSTOM_FIELD_DESCRIPTION_MAX_LENGTH}
                              className="min-h-16 text-xs"
                              onChange={(event) =>
                                onChange(row.rowId, {
                                  description: event.target.value,
                                })
                              }
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/** What the last sample document gave, shown under the upload button. */
export type SuggestionSummary = {
  fileName: string;
  /** Always-included fields the document shows. */
  alwaysIncluded: string[];
  /** Optional fields the document shows; these were selected. */
  selected: string[];
  suggested: number;
};

type FieldSuggestionPanelProps = {
  suggestions: NewFieldSuggestion[];
  summary: SuggestionSummary | null;
  onResult: (result: FieldSuggestions, fileName: string) => void;
  onAdd: (suggestion: NewFieldSuggestion) => void;
  onDismiss: (key: string) => void;
};

/** Field names as small tags; "None" when the list is empty. */
const FieldTags = ({ labels }: { labels: string[] }) =>
  labels.length ? (
    <span className="flex flex-wrap gap-1.5">
      {labels.map((label) => (
        <span
          key={label}
          className="rounded-md border bg-muted/40 px-2 py-0.5 text-xs"
        >
          {label}
        </span>
      ))}
    </span>
  ) : (
    <span className="text-muted-foreground">None</span>
  );

const ACCEPTED_FILES =
  ".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp";

/** Upload a sample RFQ; found fields are ticked and new ones offered here. */
export const FieldSuggestionPanel = ({
  suggestions,
  summary,
  onResult,
  onAdd,
  onDismiss,
}: FieldSuggestionPanelProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [fileName, setFileName] = useState("");

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    setFileName(file.name);
    try {
      let result;
      try {
        result = await suggestTemplateFields(file);
      } catch (err) {
        // No response at all (e.g. the API still starting after a restart):
        // wait briefly and try once more. Server errors are not retried.
        if (err instanceof ApiError) throw err;
        console.warn("Field suggestion got no response; retrying once.", err);
        await new Promise((resolve) =>
          setTimeout(resolve, FIELD_SUGGESTION_RETRY_DELAY_MS),
        );
        result = await suggestTemplateFields(file);
      }
      onResult(result, file.name);
    } catch (err) {
      // ApiError carries the server's message; anything else means no response.
      console.error("Field suggestion failed.", err);
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Could not reach the server to read the document. Check the API is running and try again.",
      );
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-3 rounded-md border bg-muted/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Detect fields from a sample RFQ</p>
          <p className="text-xs text-muted-foreground">
            Upload a representative RFQ document to identify its line-item
            fields. Matching catalogue fields are selected automatically, and
            any additional fields are listed for review. The document is used
            for analysis only and is not stored.
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_FILES}
          className="hidden"
          tabIndex={-1}
          onChange={(event) => void readFile(event.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          disabled={reading}
          onClick={() => inputRef.current?.click()}
        >
          {reading ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {reading
            ? "Reading document…"
            : summary
              ? "Upload another"
              : "Upload sample"}
        </Button>
      </div>
      {reading && fileName ? (
        <p className="text-xs text-muted-foreground">Reading {fileName}…</p>
      ) : null}
      {summary && !reading ? (
        <dl className="grid grid-cols-[12rem_1fr] items-start gap-x-4 gap-y-3 rounded-md border bg-background px-4 py-3 text-xs">
          <dt className={`${DETAILS_HEADING} pt-0.5`}>Document</dt>
          <dd className="break-words pt-0.5">{summary.fileName}</dd>
          <dt className={`${DETAILS_HEADING} pt-1`}>
            Always included ({summary.alwaysIncluded.length})
          </dt>
          <dd>
            <FieldTags labels={summary.alwaysIncluded} />
          </dd>
          <dt className={`${DETAILS_HEADING} pt-1`}>
            Optional fields selected ({summary.selected.length})
          </dt>
          <dd>
            <FieldTags labels={summary.selected} />
          </dd>
          <dt className={DETAILS_HEADING}>New field suggestions</dt>
          <dd>{summary.suggested || "None"}</dd>
        </dl>
      ) : null}
      {suggestions.length > 0 ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Suggested new fields ({suggestions.length})
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary"
              onClick={() => suggestions.forEach(onAdd)}
            >
              <Plus />
              Add all ({suggestions.length})
            </Button>
          </div>
          <ul className="grid gap-2 md:grid-cols-2">
            {suggestions.map((suggestion) => (
              <li
                key={suggestion.key}
                className="flex flex-col gap-2 rounded-md border bg-background p-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">{suggestion.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {dataTypeLabel(suggestion.dataType)} · Matching:{" "}
                    {matchRoleLabel(suggestion.matchRole)}
                    {suggestion.showToSupplier
                      ? null
                      : " · Not shown to suppliers"}
                  </p>
                  {suggestion.sampleValue ? (
                    <p className="mt-1 break-words text-xs">
                      Sample: {suggestion.sampleValue}
                    </p>
                  ) : null}
                  {suggestion.description ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {suggestion.description}
                    </p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onAdd(suggestion)}
                  >
                    <Plus />
                    Add
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onDismiss(suggestion.key)}
                  >
                    Dismiss
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
};
