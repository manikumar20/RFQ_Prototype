import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Field } from "@/components/feedback/PageStatus";
import { FormPage } from "@/components/layout/FormPage";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { PATHS } from "@/constants/paths";
import { ApiError } from "@/services/client";
import { createRfq } from "@/services/rfqService";
import type { RfqHeaderInput } from "@/types/rfq";

const emptyHeader = (): RfqHeaderInput => ({
  customerRfqNumber: "",
  customer: "",
  companyName: "",
  deliveryAddress: "",
  receivedDate: "",
  closingDate: "",
  closingTime: "",
  deliveryDate: "",
  docNumber: "",
  buyerEmail: "",
  deliveryLocation: "",
});

export const RfqCreatePage = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState<RfqHeaderInput>(emptyHeader);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onChange = (key: keyof RfqHeaderInput, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const rfqRequired = !form.docNumber.trim();
  const docRequired = !form.customerRfqNumber.trim();

  const onSubmit = async () => {
    setError(null);
    if (!form.customerRfqNumber.trim() && !form.docNumber.trim()) {
      setError("RFQ No. or DOC No. is required.");
      return;
    }
    setSubmitting(true);
    try {
      const created = await createRfq(form);
      toast.success(
        created.created
          ? "RFQ created."
          : "An RFQ with this RFQ No. or DOC No. already exists.",
      );
      navigate(PATHS.RFQ_UNASSIGNED);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to create RFQ. Backend create API is not available yet.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormPage
      onSubmit={onSubmit}
      error={error}
      actions={
        <>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Creating…" : "Create RFQ"}
          </Button>
          <Button type="button" variant="outline" asChild>
            <Link to={PATHS.RFQ_UNASSIGNED}>Cancel</Link>
          </Button>
        </>
      }
    >
      <Field id="customerRfqNumber" label="RFQ No." required={rfqRequired}>
        <Input
          id="customerRfqNumber"
          value={form.customerRfqNumber}
          onChange={(event) =>
            onChange("customerRfqNumber", event.target.value)
          }
        />
      </Field>
      <Field id="docNumber" label="DOC No." required={docRequired}>
        <Input
          id="docNumber"
          value={form.docNumber}
          onChange={(event) => onChange("docNumber", event.target.value)}
        />
      </Field>
      <Field id="customer" label="Customer">
        <Input
          id="customer"
          value={form.customer}
          onChange={(event) => onChange("customer", event.target.value)}
        />
      </Field>
      <Field id="receivedDate" label="Received">
        <DatePicker
          id="receivedDate"
          value={form.receivedDate}
          disableFuture
          onChange={(value) => onChange("receivedDate", value)}
        />
      </Field>
    </FormPage>
  );
};
