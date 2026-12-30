import { apiRequest } from "@/services/client";
import type { EnquiryTerms, SourcingView } from "@/types/approvals";

const post = (rfqId: string, path: string, body?: unknown, method = "POST") =>
  apiRequest<SourcingView>(`/rfqs/${rfqId}/${path}`, { method, body });

export const getSourcing = (rfqId: string) =>
  apiRequest<SourcingView>(`/rfqs/${rfqId}/sourcing`);

export const checkSuppliers = (rfqId: string) => post(rfqId, "sourcing/check");

export const submitShortlist = (rfqId: string) => post(rfqId, "shortlist/submit");

export const requestSupplierException = (
  rfqId: string,
  input: { lineItemId: number; supplierId: number; reason: string },
) => post(rfqId, "exceptions/supplier", input);

export const setEnquiryTerms = (
  rfqId: string,
  input: { enquiryIds: number[]; deadline: string | null; terms: EnquiryTerms },
) => post(rfqId, "enquiries/terms", input, "PUT");

export const submitEnquiries = (rfqId: string, enquiryIds: number[]) =>
  post(rfqId, "enquiries/submit", { enquiryIds });
