import { apiRequest } from "@/services/client";
import { listQueryString, type ListQuery } from "@/services/listQuery";
import type {
  PagedListResponse,
  Supplier,
  SupplierCapabilities,
  SupplierCapabilitiesInput,
  SupplierInput,
} from "@/types/rfq";

export const listSuppliers = (query?: ListQuery) =>
  apiRequest<PagedListResponse<Supplier>>(
    `/suppliers?${listQueryString(query)}`,
  );

export const getSupplier = (supplierId: string) =>
  apiRequest<Supplier>(`/suppliers/${supplierId}`);

export const createSupplier = (input: SupplierInput) =>
  apiRequest<Supplier>("/suppliers", { method: "POST", body: input });

export const updateSupplier = (supplierId: string, input: SupplierInput) =>
  apiRequest<Supplier>(`/suppliers/${supplierId}`, {
    method: "PATCH",
    body: input,
  });

export const deleteSupplier = (supplierId: string) =>
  apiRequest<void>(`/suppliers/${supplierId}`, { method: "DELETE" });

/** Makers (with spares flag) and categories used by supplier matching. */
export const getSupplierCapabilities = (supplierId: string) =>
  apiRequest<SupplierCapabilities>(`/suppliers/${supplierId}/capabilities`);

export const saveSupplierCapabilities = (
  supplierId: string,
  input: SupplierCapabilitiesInput,
) =>
  apiRequest<SupplierCapabilities>(`/suppliers/${supplierId}/capabilities`, {
    method: "PUT",
    body: input,
  });
