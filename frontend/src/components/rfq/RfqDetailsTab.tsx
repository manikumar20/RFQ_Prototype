import { X } from "lucide-react";
import { Field } from "@/components/feedback/PageStatus";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RFQ_SOURCES, RFQ_STATUS_LABELS } from "@/constants/rfq";
import { toReceivedDisplay } from "@/lib/dates";
import type { RfqDetail, RfqHeaderInput, User } from "@/types/rfq";
import type { LineItemTemplate } from "@/types/templates";

type TemplateSelectFieldProps = {
  rfq: RfqDetail;
  templates: LineItemTemplate[];
  locked: boolean;
  saving: boolean;
  onChange: (templateId: number) => void;
};

const TemplateSelectField = ({
  rfq,
  templates,
  locked,
  saving,
  onChange,
}: TemplateSelectFieldProps) => {
  const currentId = rfq.templateId ? String(rfq.templateId) : "";
  const currentMissing =
    currentId &&
    !templates.some((template) => String(template.id) === currentId);
  // The primary template is always listed first.
  const ordered = [...templates].sort(
    (left, right) => Number(right.isPrimary) - Number(left.isPrimary),
  );
  return (
    <Field id="lineTemplate" label="RFQ Template" required>
      <Select
        value={currentId}
        onValueChange={(value) => onChange(Number(value))}
        disabled={locked || saving}
      >
        <SelectTrigger id="lineTemplate">
          <SelectValue placeholder="Select RFQ template" />
        </SelectTrigger>
        <SelectContent>
          {currentMissing ? (
            <SelectItem value={currentId} disabled>
              {rfq.templateName || "Current template"}
            </SelectItem>
          ) : null}
          {ordered.map((template) => (
            <SelectItem key={template.id} value={String(template.id)}>
              <span className="inline-flex items-center gap-2">
                {template.name}
                {template.isPrimary ? (
                  <span className="inline-flex rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                    Primary
                  </span>
                ) : null}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        {locked
          ? "The template cannot be changed after matching has started."
          : "Choose before uploading documents."}
      </p>
    </Field>
  );
};

type BuyerFieldsProps = {
  header: RfqHeaderInput;
  buyerEmailError?: string;
  onHeaderChange: (patch: Partial<RfqHeaderInput>) => void;
};

/** Buyer email, closing date / time and delivery location (filled from documents). */
const BuyerFields = ({
  header,
  buyerEmailError,
  onHeaderChange,
}: BuyerFieldsProps) => (
  <>
    <Field id="buyerEmail" label="Buyer Email" required error={buyerEmailError}>
      <Input
        id="buyerEmail"
        type="email"
        value={header.buyerEmail}
        aria-invalid={Boolean(buyerEmailError)}
        onChange={(event) => onHeaderChange({ buyerEmail: event.target.value })}
      />
    </Field>
    <Field id="closingDate" label="Closing Date / Time">
      <div className="flex gap-2">
        <DatePicker
          id="closingDate"
          className="min-w-0 flex-1"
          value={header.closingDate}
          onChange={(value) =>
            // A picked date starts at 12:00 AM; clearing the date clears the time.
            onHeaderChange({
              closingDate: value,
              closingTime: value ? header.closingTime || "00:00" : "",
            })
          }
        />
        <Input
          id="closingTime"
          type="time"
          aria-label="Closing time"
          className="w-32 shrink-0 cursor-pointer"
          value={header.closingTime}
          onClick={(event) => {
            // Open the time picker from anywhere in the box, not just the icon.
            try {
              event.currentTarget.showPicker();
            } catch {
              // Older browsers: the native control still works.
            }
          }}
          onChange={(event) =>
            onHeaderChange({ closingTime: event.target.value })
          }
        />
      </div>
    </Field>
    <Field id="deliveryLocation" label="Delivery Location">
      <Input
        id="deliveryLocation"
        value={header.deliveryLocation}
        onChange={(event) =>
          onHeaderChange({ deliveryLocation: event.target.value })
        }
      />
    </Field>
  </>
);

type AssignUserFieldProps = {
  assignUserId: string;
  users: User[];
  assignLocked: boolean;
  onAssignUserIdChange: (userId: string) => void;
};

const AssignUserField = ({
  assignUserId,
  users,
  assignLocked,
  onAssignUserIdChange,
}: AssignUserFieldProps) => (
  <Field id="assignUser" label="Assign user">
    <div className="flex items-center gap-2">
      <Select
        key={assignUserId || "unassigned"}
        value={assignUserId || undefined}
        onValueChange={onAssignUserIdChange}
        disabled={assignLocked}
      >
        <SelectTrigger id="assignUser">
          <SelectValue placeholder="Assign user" />
        </SelectTrigger>
        <SelectContent>
          {users.map((user) => (
            <SelectItem key={user.id} value={String(user.id)}>
              {user.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {assignUserId && !assignLocked ? (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0 bg-background text-destructive hover:bg-background hover:text-destructive"
          aria-label="Remove assignee"
          onClick={() => onAssignUserIdChange("")}
        >
          <X />
        </Button>
      ) : null}
    </div>
  </Field>
);

type RfqDetailsTabProps = {
  rfq: RfqDetail;
  header: RfqHeaderInput;
  canAssign: boolean;
  assignLocked?: boolean;
  users: User[];
  assignUserId: string;
  templates: LineItemTemplate[];
  templateLocked: boolean;
  templateSaving: boolean;
  buyerEmailError?: string;
  onHeaderChange: (patch: Partial<RfqHeaderInput>) => void;
  onAssignUserIdChange: (userId: string) => void;
  onTemplateChange: (templateId: number) => void;
  onSubmit: () => void;
};

export const RfqDetailsTab = ({
  rfq,
  header,
  canAssign,
  assignLocked = false,
  users,
  assignUserId,
  templates,
  templateLocked,
  templateSaving,
  buyerEmailError,
  onHeaderChange,
  onAssignUserIdChange,
  onTemplateChange,
  onSubmit,
}: RfqDetailsTabProps) => {
  const templateField = (
    <TemplateSelectField
      rfq={rfq}
      templates={templates}
      locked={templateLocked}
      saving={templateSaving}
      onChange={onTemplateChange}
    />
  );
  const buyerFields = (
    <BuyerFields
      header={header}
      buyerEmailError={buyerEmailError}
      onHeaderChange={onHeaderChange}
    />
  );

  if (rfq.source === RFQ_SOURCES.EMAIL) {
    return (
      <form
        id="rfq-header-form"
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <Field id="internalId" label="Internal RFQ ID">
          <Input id="internalId" value={rfq.internalId} readOnly />
        </Field>
        <Field id="status" label="Status">
          <Input
            id="status"
            value={RFQ_STATUS_LABELS[rfq.status] ?? rfq.status}
            readOnly
          />
        </Field>
        <Field id="rfqNumber" label="RFQ No.">
          <Input id="rfqNumber" value={rfq.customerRfqNumber || "—"} readOnly />
        </Field>
        <Field id="docNumber" label="DOC No.">
          <Input id="docNumber" value={rfq.docNumber || "—"} readOnly />
        </Field>
        <Field id="emailSubject" label="Email Sub">
          <Input id="emailSubject" value={rfq.emailSubject || "—"} readOnly />
        </Field>
        <Field id="emailReceivedAt" label="Date and Time">
          <Input
            id="emailReceivedAt"
            value={toReceivedDisplay(rfq) || "—"}
            readOnly
          />
        </Field>
        <Field id="customer" label="Customer">
          <Input
            id="customer"
            value={header.customer}
            onChange={(event) =>
              onHeaderChange({ customer: event.target.value })
            }
          />
        </Field>
        <Field id="companyName" label="Company Name">
          <Input
            id="companyName"
            value={header.companyName}
            onChange={(event) =>
              onHeaderChange({ companyName: event.target.value })
            }
          />
        </Field>
        {canAssign ? (
          <AssignUserField
            assignUserId={assignUserId}
            users={users}
            assignLocked={assignLocked}
            onAssignUserIdChange={onAssignUserIdChange}
          />
        ) : null}
        {templateField}
        {buyerFields}
        <Field
          id="deliveryAddress"
          label="Delivery Address"
          className="md:col-span-2"
        >
          <Textarea
            id="deliveryAddress"
            value={header.deliveryAddress}
            onChange={(event) =>
              onHeaderChange({ deliveryAddress: event.target.value })
            }
          />
        </Field>
      </form>
    );
  }

  return (
    <form
      id="rfq-header-form"
      className="grid gap-4 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Field id="internalId" label="Internal RFQ ID">
        <Input id="internalId" value={rfq.internalId} readOnly />
      </Field>
      <Field id="status" label="Status">
        <Input
          id="status"
          value={RFQ_STATUS_LABELS[rfq.status] ?? rfq.status}
          readOnly
        />
      </Field>
      <Field
        id="customerRfqNumber"
        label="RFQ No."
        required={!header.docNumber.trim()}
      >
        <Input
          id="customerRfqNumber"
          value={header.customerRfqNumber}
          onChange={(event) =>
            onHeaderChange({ customerRfqNumber: event.target.value })
          }
        />
      </Field>
      <Field
        id="docNumber"
        label="DOC No."
        required={!header.customerRfqNumber.trim()}
      >
        <Input
          id="docNumber"
          value={header.docNumber}
          onChange={(event) =>
            onHeaderChange({ docNumber: event.target.value })
          }
        />
      </Field>
      <Field id="customer" label="Customer">
        <Input
          id="customer"
          value={header.customer}
          onChange={(event) => onHeaderChange({ customer: event.target.value })}
        />
      </Field>
      <Field id="companyName" label="Company Name">
        <Input
          id="companyName"
          value={header.companyName}
          onChange={(event) =>
            onHeaderChange({ companyName: event.target.value })
          }
        />
      </Field>
      <Field id="receivedDate" label="Received">
        <DatePicker
          id="receivedDate"
          value={header.receivedDate}
          disableFuture
          onChange={(value) => onHeaderChange({ receivedDate: value })}
        />
      </Field>
      {canAssign ? (
        <AssignUserField
          assignUserId={assignUserId}
          users={users}
          assignLocked={assignLocked}
          onAssignUserIdChange={onAssignUserIdChange}
        />
      ) : null}
      {templateField}
      {buyerFields}
      <Field
        id="deliveryAddress"
        label="Delivery Address"
        className="md:col-span-2"
      >
        <Textarea
          id="deliveryAddress"
          value={header.deliveryAddress}
          onChange={(event) =>
            onHeaderChange({ deliveryAddress: event.target.value })
          }
        />
      </Field>
    </form>
  );
};
