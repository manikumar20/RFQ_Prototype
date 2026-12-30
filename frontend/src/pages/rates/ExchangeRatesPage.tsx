import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { Field, PageStatus } from "@/components/feedback/PageStatus";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/approvals";
import { addRate, listRates } from "@/services/quoteService";
import type { FxRate } from "@/types/quotes";

const EMPTY = { currency: "", rate: "", rateDate: new Date().toISOString().slice(0, 10), source: "" };

export const ExchangeRatesPage = () => {
  const [data, setData] = useState<{ baseCurrency: string; items: FxRate[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    listRates().then(setData).catch((err) => setError(errorMessage(err, "Unable to load the rates.")));
  }, []);
  if (!data) return <PageStatus loading={!error} error={error} />;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      setData(await addRate({ ...draft, rate: Number(draft.rate) }));
      setDraft(EMPTY);
      toast.success("Rate saved.");
    } catch (err) {
      toast.error(errorMessage(err, "Unable to save the rate."));
    } finally {
      setBusy(false);
    }
  };
  const field = (key: keyof typeof EMPTY, label: string, type = "text", placeholder = "") => (
    <Field id={key} label={label} required>
      <Input
        id={key}
        type={type}
        step="any"
        min={type === "number" ? "0" : undefined}
        required
        placeholder={placeholder}
        value={draft[key]}
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
      />
    </Field>
  );
  return (
    <Card className="min-h-0 flex-1 overflow-auto">
      <CardContent className="space-y-6 p-4 text-sm">
        <p className="text-muted-foreground">
          Quotes are compared in {data.baseCurrency}. A submitted award keeps the rates it was made with, so a new rate changes later comparisons only.
        </p>
        <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(event) => void save(event)}>
          {field("currency", "Currency", "text", "USD")}
          {field("rate", `${data.baseCurrency} for one unit`, "number", "3.6725")}
          {field("rateDate", "Rate date", "date")}
          {field("source", "Source", "text", "Central bank")}
          <Button type="submit" disabled={busy}>Save rate</Button>
        </form>
        <table className="w-full max-w-3xl">
          <thead>
            <tr className="text-left text-muted-foreground">
              {["Currency", `${data.baseCurrency} for one unit`, "Rate date", "Source"].map((label) => (
                <th key={label} className="py-2 pr-4 font-medium">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.items.map((rate) => (
              <tr key={rate.id} className="border-t">
                <td className="py-2 pr-4 font-medium">{rate.currency}</td>
                <td className="py-2 pr-4 tabular-nums">{rate.rate}</td>
                <td className="py-2 pr-4">{rate.rateDate}</td>
                <td className="py-2 pr-4">{rate.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.items.length ? null : <p className="text-muted-foreground">No rates yet. Quotes in another currency cannot be scored.</p>}
      </CardContent>
    </Card>
  );
};
