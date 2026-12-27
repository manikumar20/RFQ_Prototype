import { RFQ_PAGE_SIZE } from "@/constants/rfq";

export type ListQuery = {
  page?: number;
  pageSize?: number;
  q?: string;
  country?: string;
  status?: string;
};

export const listQueryString = (query?: ListQuery) => {
  const params = new URLSearchParams();
  params.set("page", String(query?.page ?? 1));
  params.set("pageSize", String(query?.pageSize ?? RFQ_PAGE_SIZE));
  const q = query?.q?.trim();
  if (q) params.set("q", q);
  const country = query?.country?.trim();
  if (country) params.set("country", country);
  const status = query?.status?.trim();
  if (status) params.set("status", status);
  return params.toString();
};
