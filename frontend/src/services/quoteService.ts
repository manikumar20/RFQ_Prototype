import { apiDownload, apiRequest } from "@/services/client";
import type { Allocation, Dashboard, FxRate, Quote, QuotesView } from "@/types/quotes";

export const getQuotes = (rfqId: string) => apiRequest<QuotesView>(`/rfqs/${rfqId}/quotes`);

export const addQuote = (rfqId: string, enquiryId: number) =>
  apiRequest<QuotesView>(`/rfqs/${rfqId}/quotes`, { method: "POST", body: { enquiryId } });

export const confirmQuote = (rfqId: string, quote: Quote) =>
  apiRequest<QuotesView>(`/rfqs/${rfqId}/quotes/${quote.id}`, { method: "PUT", body: quote });

export const submitAward = (rfqId: string, allocations: Allocation[]) =>
  apiRequest<QuotesView>(`/rfqs/${rfqId}/award`, { method: "POST", body: { allocations } });

export const explainRanking = (rfqId: string) =>
  apiRequest<{ text: string }>(`/rfqs/${rfqId}/comparison/explain`, { method: "POST" });

export const downloadEvidencePack = (rfqId: string, name: string) =>
  apiDownload(`/rfqs/${rfqId}/evidence-pack`, `${name}-evidence.zip`);

export const downloadAudit = (rfqId: string, name: string) =>
  apiDownload(`/rfqs/${rfqId}/audit.csv`, `${name}-audit.csv`);

export const getDashboard = () => apiRequest<Dashboard>("/dashboard");

type Rates = { baseCurrency: string; items: FxRate[] };
export const listRates = () => apiRequest<Rates>("/fx-rates");
export const addRate = (rate: Omit<FxRate, "id">) =>
  apiRequest<Rates>("/fx-rates", { method: "POST", body: rate });
