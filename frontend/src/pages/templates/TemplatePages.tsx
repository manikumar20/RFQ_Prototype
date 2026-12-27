import { Fragment, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Field, PageActions } from "@/components/feedback/PageStatus";
import { FormPage } from "@/components/layout/FormPage";
import { ListPage } from "@/components/layout/ListPage";
import { MasterStatusSelect } from "@/components/masters/MasterStatusSelect";
import {
  ClickableRow,
  DataTable,
  TableCell,
  TableHead,
} from "@/components/table/DataTable";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PATHS, templateDetailPath } from "@/constants/paths";
import {
  MASTER_STATUS_LABELS,
  MASTER_STATUSES,
  RFQ_PAGE_SIZE,
} from "@/constants/rfq";
import { FIELD_REQUIRED_MODES } from "@/constants/templates";
import { ApiError } from "@/services/client";
import {
  createTemplate,
  getTemplate,
  listFieldCatalog,
  listTemplates,
  setTemplatePrimary,
  updateTemplate,
} from "@/services/templateService";
import { OverflowCell } from "@/components/table/OverflowText";
import { dash } from "@/lib/format";
import {
  CustomFieldsTable,
  ExpandToggle,
  FIELD_TYPE_LABELS,
  FieldDetails,
  FieldSuggestionPanel,
  REQUIRED_OPTIONS,
  customFieldSignature,
  useOpenRows,
  type SuggestionSummary,
  newCustomField,
  requiredFromValue,
  withCustomKeys,
  type CustomFieldRow,
} from "@/pages/templates/TemplateCustomFields";
import type {
  FieldCatalogEntry,
  FieldRequiredMode,
  FieldSuggestions,
  LineItemTemplate,
  MatchedFieldSuggestion,
  NewFieldSuggestion,
  TemplateInput,
  TemplateStatus,
} from "@/types/templates";

type FieldSetting = {
  required: FieldRequiredMode;
  showToSupplier: boolean;
};

type FieldSettings = Record<string, FieldSetting>;

type TemplateFormState = Omit<TemplateInput, "fields">;

const newFieldSetting = (entry: FieldCatalogEntry): FieldSetting => ({
  required: FIELD_REQUIRED_MODES.NO,
  showToSupplier: entry.supplierShareable,
});

const emptyTemplate = (): TemplateFormState => ({
  name: "",
  description: "",
  status: MASTER_STATUSES.ACTIVE,
});

/** What Save would send, so Save only enables when something changed. */
const formSignature = (
  form: TemplateFormState,
  settings: FieldSettings,
  catalog: FieldCatalogEntry[],
  customFields: CustomFieldRow[],
) =>
  JSON.stringify({
    name: form.name.trim(),
    description: form.description.trim(),
    status: form.status,
    fields: catalog
      .filter((entry) => settings[entry.key])
      .map((entry) => [
        entry.key,
        settings[entry.key].required,
        settings[entry.key].showToSupplier,
      ]),
    custom: customFieldSignature(customFields),
  });

const sameLabel = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

export const TemplateListPage = () => {
  const navigate = useNavigate();
  const [includeInactive, setIncludeInactive] = useState(false);
  const [templates, setTemplates] = useState<LineItemTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(RFQ_PAGE_SIZE);
  const [primaryBusyId, setPrimaryBusyId] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [primaryChange, setPrimaryChange] = useState<{
    template: LineItemTemplate;
    isPrimary: boolean;
  } | null>(null);
  const currentPrimary = templates.find((template) => template.isPrimary);

  const togglePrimary = async (
    template: LineItemTemplate,
    isPrimary: boolean,
  ) => {
    setPrimaryBusyId(template.id);
    try {
      await setTemplatePrimary(template.id, isPrimary);
      // The server re-sorts so the primary template comes first.
      setTemplates(await listTemplates(includeInactive));
      toast.success(
        isPrimary
          ? `${template.name} is now the primary template.`
          : `${template.name} is no longer primary.`,
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Unable to update the template.",
      );
    } finally {
      setPrimaryBusyId(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      setPage(1);
      try {
        const data = await listTemplates(includeInactive);
        if (!cancelled) setTemplates(data);
      } catch (err) {
        if (!cancelled) {
          setTemplates([]);
          setError(
            err instanceof ApiError
              ? err.message
              : "Unable to load RFQ templates.",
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
  }, [includeInactive]);

  // The API returns every template, so search runs here.
  const search = q.trim().toLowerCase();
  const matches = search
    ? templates.filter(
        (template) =>
          String(template.id) === search ||
          template.name.toLowerCase().includes(search) ||
          template.description.toLowerCase().includes(search),
      )
    : templates;
  const pageItems = matches.slice((page - 1) * pageSize, page * pageSize);

  return (
    <ListPage
      toolbar={
        <PageActions>
          <Input
            className="min-w-[16rem] w-full max-w-md sm:w-[22rem] sm:flex-none"
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setPage(1);
            }}
            placeholder="Search ID or name"
          />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={includeInactive}
              onCheckedChange={setIncludeInactive}
              aria-label="Show inactive RFQ templates"
            />
            Show inactive
          </label>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <Button asChild>
              <Link to={PATHS.TEMPLATE_NEW}>New RFQ Template</Link>
            </Button>
          </div>
        </PageActions>
      }
      page={page}
      pageSize={pageSize}
      total={matches.length}
      onPageChange={setPage}
      onPageSizeChange={(nextPageSize) => {
        setPageSize(nextPageSize);
        setPage(1);
      }}
    >
      <DataTable
        columnCount={7}
        loading={loading}
        error={error}
        empty={search ? "No matching RFQ templates." : "No RFQ templates yet."}
        isEmpty={matches.length === 0}
        headers={
          <>
            <TableHead>ID</TableHead>
            <TableHead>Template Name</TableHead>
            <TableHead>Primary</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Fields</TableHead>
            <TableHead>Used By</TableHead>
            <TableHead>Status</TableHead>
          </>
        }
      >
        {pageItems.map((template) => (
          <ClickableRow
            key={template.id}
            onActivate={() => navigate(templateDetailPath(template.id))}
          >
            <TableCell className="text-muted-foreground">
              {template.id}
            </TableCell>
            <TableCell className="whitespace-nowrap">
              <span className="font-medium text-primary">{template.name}</span>
            </TableCell>
            <TableCell>
              <Switch
                checked={template.isPrimary}
                disabled={
                  primaryBusyId !== null ||
                  template.status !== MASTER_STATUSES.ACTIVE ||
                  (template.isPrimary && template.isDefault)
                }
                onCheckedChange={(checked) =>
                  setPrimaryChange({ template, isPrimary: checked })
                }
                aria-label={`Make ${template.name} the primary template`}
              />
            </TableCell>
            <TableCell className="max-w-[24rem]">
              <OverflowCell text={dash(template.description)} />
            </TableCell>
            <TableCell>{template.fields.length}</TableCell>
            <TableCell>
              {template.rfqCount} {template.rfqCount === 1 ? "RFQ" : "RFQs"}
            </TableCell>
            <TableCell>
              {MASTER_STATUS_LABELS[template.status] ?? template.status}
            </TableCell>
          </ClickableRow>
        ))}
      </DataTable>
      <ConfirmDialog
        open={primaryChange !== null}
        title={
          primaryChange?.isPrimary
            ? "Make primary template?"
            : "Remove primary template?"
        }
        description={
          !primaryChange
            ? ""
            : primaryChange.isPrimary
              ? `${primaryChange.template.name} will be listed first on this page and in the RFQ template dropdown.${
                  currentPrimary &&
                  currentPrimary.id !== primaryChange.template.id
                    ? ` ${currentPrimary.name} will no longer be primary.`
                    : ""
                }`
              : `${primaryChange.template.name} will no longer be primary. The Default template becomes primary.`
        }
        confirmLabel={primaryChange?.isPrimary ? "Make Primary" : "Remove"}
        pending={primaryBusyId !== null}
        onCancel={() => setPrimaryChange(null)}
        onConfirm={() => {
          const change = primaryChange;
          setPrimaryChange(null);
          if (change) void togglePrimary(change.template, change.isPrimary);
        }}
      />
    </ListPage>
  );
};

type FieldPickerTableProps = {
  title: string;
  hint: string;
  entries: FieldCatalogEntry[];
  settings: FieldSettings;
  /** Fields the sample document showed, keyed by field key. */
  found?: Record<string, MatchedFieldSuggestion>;
  locked?: boolean;
  readOnly?: boolean;
  onToggle: (entry: FieldCatalogEntry, included: boolean) => void;
  onChange: (key: string, patch: Partial<FieldSetting>) => void;
};

/** One row per field; expand a row to see what the field holds and how it is used. */
const FieldPickerTable = ({
  title,
  hint,
  entries,
  settings,
  found = {},
  locked = false,
  readOnly = false,
  onToggle,
  onChange,
}: FieldPickerTableProps) => {
  const { isOpen, toggle } = useOpenRows();
  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-muted">
            <tr>
              <TableHead className="w-12">
                <span className="sr-only">Include</span>
              </TableHead>
              <TableHead>Field</TableHead>
              <TableHead className="w-[17rem]">Required</TableHead>
              <TableHead className="w-[15rem]">Show to Supplier</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Details</span>
              </TableHead>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const setting = settings[entry.key];
              const open = isOpen(entry.key);
              return (
                <Fragment key={entry.key}>
                  <tr className="border-t border-border align-middle">
                    <td className="px-4 py-2">
                      <Checkbox
                        checked={Boolean(setting)}
                        disabled={locked || readOnly}
                        onCheckedChange={(checked) => onToggle(entry, checked)}
                        aria-label={`Include ${entry.label}`}
                      />
                    </td>
                    <td className="px-4 py-2">
                      <button
                        type="button"
                        className="flex min-w-0 flex-wrap items-center gap-2 text-left font-medium"
                        onClick={() => toggle(entry.key)}
                      >
                        {entry.label}
                        {found[entry.key] ? (
                          <span className="inline-flex rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                            Found in document
                          </span>
                        ) : null}
                      </button>
                    </td>
                    <td className="px-4 py-2">
                      {setting ? (
                        <Select
                          value={setting.required}
                          disabled={readOnly}
                          onValueChange={(value) =>
                            onChange(entry.key, {
                              required: requiredFromValue(value),
                            })
                          }
                        >
                          <SelectTrigger
                            className="h-9"
                            aria-label={`${entry.label} required`}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {REQUIRED_OPTIONS.map((option) => (
                              <SelectItem
                                key={option.value}
                                value={option.value}
                              >
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      {!setting ? (
                        <span className="text-muted-foreground">—</span>
                      ) : entry.supplierShareable ? (
                        <label className="flex items-center gap-2">
                          <Checkbox
                            checked={setting.showToSupplier}
                            disabled={readOnly}
                            onCheckedChange={(checked) =>
                              onChange(entry.key, { showToSupplier: checked })
                            }
                            aria-label={`Show ${entry.label} to supplier`}
                          />
                          Show
                        </label>
                      ) : (
                        <span className="flex items-center gap-2 text-muted-foreground">
                          <Checkbox
                            checked={false}
                            disabled
                            onCheckedChange={() => undefined}
                            aria-label={`Show ${entry.label} to supplier`}
                          />
                          Never sent
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <ExpandToggle
                        open={open}
                        label={entry.label}
                        onToggle={() => toggle(entry.key)}
                      />
                    </td>
                  </tr>
                  {open ? (
                    <tr>
                      <td />
                      <td colSpan={4} className="px-4 pb-4 pt-1">
                        <FieldDetails
                          description={entry.description}
                          type={
                            FIELD_TYPE_LABELS[entry.dataType] ?? entry.dataType
                          }
                          matching={
                            entry.matchingUse ?? "Not used in matching."
                          }
                          shareable={entry.supplierShareable}
                        />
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

export const TemplateFormPage = () => {
  const { templateId } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState<TemplateFormState>(emptyTemplate);
  const [catalog, setCatalog] = useState<FieldCatalogEntry[]>([]);
  const [settings, setSettings] = useState<FieldSettings>({});
  const [isDefault, setIsDefault] = useState(false);
  const [isPrimary, setIsPrimary] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savedSignature, setSavedSignature] = useState("");
  const [customFields, setCustomFields] = useState<CustomFieldRow[]>([]);
  const [found, setFound] = useState<Record<string, MatchedFieldSuggestion>>(
    {},
  );
  const [suggestions, setSuggestions] = useState<NewFieldSuggestion[]>([]);
  const [suggestionSummary, setSuggestionSummary] =
    useState<SuggestionSummary | null>(null);
  const isEdit = Boolean(templateId);

  useEffect(() => {
    const load = async () => {
      try {
        const [entries, template] = await Promise.all([
          listFieldCatalog(),
          templateId ? getTemplate(templateId) : Promise.resolve(null),
        ]);
        const sorted = [...entries].sort((a, b) => a.sortOrder - b.sortOrder);
        const next: FieldSettings = {};
        sorted
          .filter((entry) => entry.isDefault)
          .forEach((entry) => {
            next[entry.key] = newFieldSetting(entry);
          });
        const loadedForm: TemplateFormState = template
          ? {
              name: template.name,
              description: template.description,
              status: template.status,
            }
          : emptyTemplate();
        const loadedCustom: CustomFieldRow[] = [];
        if (template) {
          setForm(loadedForm);
          setIsDefault(template.isDefault);
          setIsPrimary(template.isPrimary);
          template.fields.forEach((field) => {
            if (field.isCustom) {
              loadedCustom.push(
                newCustomField({
                  key: field.key,
                  label: field.label,
                  dataType: field.dataType as CustomFieldRow["dataType"],
                  description: field.description,
                  matchRole: field.matchRole as CustomFieldRow["matchRole"],
                  required: field.required,
                  showToSupplier: field.showToSupplier,
                }),
              );
              return;
            }
            next[field.key] = {
              required: field.required,
              showToSupplier: field.showToSupplier,
            };
          });
        }
        setCatalog(sorted);
        setSettings(next);
        setCustomFields(loadedCustom);
        setSavedSignature(
          formSignature(loadedForm, next, sorted, loadedCustom),
        );
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Unable to load template.",
        );
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [templateId]);

  const toggleField = (entry: FieldCatalogEntry, included: boolean) => {
    setSettings((current) => {
      const next = { ...current };
      if (included) next[entry.key] = newFieldSetting(entry);
      else delete next[entry.key];
      return next;
    });
  };

  const changeField = (key: string, patch: Partial<FieldSetting>) => {
    setSettings((current) => ({
      ...current,
      [key]: { ...current[key], ...patch },
    }));
  };

  const changeCustomField = (rowId: string, patch: Partial<CustomFieldRow>) => {
    setCustomFields((current) =>
      current.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)),
    );
  };

  /** Ticks catalogue fields the sample shows and lists the new ones. */
  /**
   * Each sample starts from scratch: only the always-included fields, then
   * the optional fields this document shows. Earlier picks are replaced.
   */
  const applySuggestions = (result: FieldSuggestions, fileName: string) => {
    const matchedKeys = new Set(result.matched.map((match) => match.key));
    const next: FieldSettings = {};
    catalog
      .filter((entry) => entry.isDefault || matchedKeys.has(entry.key))
      .forEach((entry) => {
        next[entry.key] = newFieldSetting(entry);
      });
    setSettings(next);
    setCustomFields([]);
    setFound(
      Object.fromEntries(result.matched.map((match) => [match.key, match])),
    );
    setSuggestions(result.suggested);
    const labelsWhere = (isDefault: boolean) =>
      catalog
        .filter(
          (entry) =>
            entry.isDefault === isDefault && matchedKeys.has(entry.key),
        )
        .map((entry) => entry.label);
    setSuggestionSummary({
      fileName,
      alwaysIncluded: labelsWhere(true),
      selected: labelsWhere(false),
      suggested: result.suggested.length,
    });
    toast.success("Document analysed. Review the detected fields below.");
  };

  const addSuggestion = (suggestion: NewFieldSuggestion) => {
    setCustomFields((current) =>
      current.some((row) => sameLabel(row.label, suggestion.label))
        ? current
        : [
            ...current,
            newCustomField({
              label: suggestion.label,
              dataType: suggestion.dataType,
              description: suggestion.description,
              matchRole: suggestion.matchRole,
              sampleValue: suggestion.sampleValue,
              showToSupplier: suggestion.showToSupplier,
            }),
          ],
    );
    setSuggestions((current) =>
      current.filter((item) => item.key !== suggestion.key),
    );
  };

  const onSubmit = async () => {
    if (isDefault || !hasChanges) return;
    if (customFields.some((row) => !row.label.trim())) {
      setError("Give every template-specific field a name.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const keyed = withCustomKeys(customFields);
      const payload: TemplateInput = {
        ...form,
        status: isDefault || isPrimary ? MASTER_STATUSES.ACTIVE : form.status,
        fields: [
          ...catalog
            .filter((entry) => settings[entry.key])
            .map((entry) => ({
              key: entry.key,
              required: settings[entry.key].required,
              showToSupplier:
                entry.supplierShareable && settings[entry.key].showToSupplier,
            })),
          ...keyed.map((row) => ({
            key: row.key,
            required: row.required,
            showToSupplier: row.showToSupplier,
            custom: {
              label: row.label.trim(),
              dataType: row.dataType,
              description: row.description.trim(),
              matchRole: row.matchRole,
            },
          })),
        ],
      };
      if (templateId) {
        await updateTemplate(templateId, payload);
        toast.success("RFQ template saved.");
      } else {
        await createTemplate(payload);
        toast.success("RFQ template created.");
      }
      navigate(PATHS.TEMPLATES);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to save template.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const defaultEntries = catalog.filter((entry) => entry.isDefault);
  const optionalEntries = catalog.filter((entry) => !entry.isDefault);
  const includedCount =
    catalog.filter((entry) => settings[entry.key]).length + customFields.length;
  const statusLocked = isDefault || isPrimary;
  const hasChanges =
    !loading &&
    formSignature(form, settings, catalog, customFields) !== savedSignature;

  return (
    <>
      <FormPage
        onSubmit={onSubmit}
        isEdit={isEdit}
        entityLabel="RFQ template"
        loading={loading}
        error={error}
        skeletonFields={6}
        submitting={submitting}
        actions={
          <>
            {!isDefault ? (
              <Button type="submit" disabled={submitting || !hasChanges}>
                {submitting ? "Saving…" : "Save"}
              </Button>
            ) : null}
          </>
        }
      >
        <Field id="templateName" label="Template Name" required>
          <Input
            id="templateName"
            required
            disabled={isDefault}
            value={form.name}
            onChange={(event) =>
              setForm((current) => ({ ...current, name: event.target.value }))
            }
          />
        </Field>
        <Field id="status" label="Status">
          <MasterStatusSelect
            id="status"
            value={statusLocked ? MASTER_STATUSES.ACTIVE : form.status}
            disabled={statusLocked}
            onChange={(status: TemplateStatus) =>
              setForm((current) => ({ ...current, status }))
            }
          />
          {isDefault ? (
            <p className="text-xs text-muted-foreground">
              The Default template is always active and cannot be edited. Create
              a new template to use other fields.
            </p>
          ) : isPrimary ? (
            <p className="text-xs text-muted-foreground">
              The primary template cannot be made inactive. Make another
              template primary first.
            </p>
          ) : null}
        </Field>
        <div className="md:col-span-2">
          <Field id="templateDescription" label="Description">
            <Textarea
              id="templateDescription"
              disabled={isDefault}
              value={form.description}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
            />
          </Field>
        </div>
        <div className="space-y-4 md:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold">Line Item Fields</p>
            <p className="text-xs text-muted-foreground">
              {includedCount} fields included
            </p>
          </div>
          {!isEdit ? (
            <FieldSuggestionPanel
              suggestions={suggestions}
              summary={suggestionSummary}
              onResult={applySuggestions}
              onAdd={addSuggestion}
              onDismiss={(key) =>
                setSuggestions((current) =>
                  current.filter((item) => item.key !== key),
                )
              }
            />
          ) : null}
          <FieldPickerTable
            title="Always included"
            hint={
              isDefault
                ? "The fields every RFQ uses when no other template is chosen."
                : "Every template has these fields. You can still set whether they are required and shown to suppliers."
            }
            entries={defaultEntries}
            settings={settings}
            found={found}
            locked
            readOnly={isDefault}
            onToggle={toggleField}
            onChange={changeField}
          />
          {!isDefault ? (
            <FieldPickerTable
              title="Optional fields"
              hint="Tick a field to have the AI read it from RFQ documents."
              entries={optionalEntries}
              settings={settings}
              found={found}
              onToggle={toggleField}
              onChange={changeField}
            />
          ) : null}
          {!isDefault ? (
            <CustomFieldsTable
              rows={customFields}
              onChange={changeCustomField}
              onRemove={(rowId) =>
                setCustomFields((current) =>
                  current.filter((row) => row.rowId !== rowId),
                )
              }
            />
          ) : null}
        </div>
      </FormPage>
    </>
  );
};
