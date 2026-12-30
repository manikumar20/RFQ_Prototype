import { apiDownload, apiRequest } from "@/services/client";
import { listQueryString, type ListQuery } from "@/services/listQuery";
import type {
  CertificateImportReport,
  PagedListResponse,
  Supplier,
  SupplierCertificate,
  SupplierCertificateInput,
  SupplierRestriction,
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

export const listCertificates = (supplierId: string) =>
  apiRequest<SupplierCertificate[]>(`/suppliers/${supplierId}/certificates`);

/** Adds a certificate, or changes the one with the given id. */
export const saveCertificate = (
  supplierId: string,
  certificateId: number | null,
  input: SupplierCertificateInput,
) =>
  apiRequest<SupplierCertificate>(
    `/suppliers/${supplierId}/certificates${certificateId === null ? "" : `/${certificateId}`}`,
    { method: certificateId === null ? "POST" : "PATCH", body: input },
  );

export const deleteCertificate = (supplierId: string, certificateId: number) =>
  apiRequest<void>(`/suppliers/${supplierId}/certificates/${certificateId}`, {
    method: "DELETE",
  });

export const uploadCertificateDocument = (
  supplierId: string,
  certificateId: number,
  file: File,
) => {
  const body = new FormData();
  body.append("file", file);
  return apiRequest<SupplierCertificate>(
    `/suppliers/${supplierId}/certificates/${certificateId}/document`,
    { method: "POST", body },
  );
};

export const downloadCertificateDocument = (
  supplierId: string,
  certificateId: number,
  fileName: string,
) =>
  apiDownload(
    `/suppliers/${supplierId}/certificates/${certificateId}/document`,
    fileName,
  );

export const importCertificates = (csv: string) =>
  apiRequest<CertificateImportReport>("/suppliers/certificates/import", {
    method: "POST",
    body: { csv },
  });

export const listRestrictions = (supplierId: string) =>
  apiRequest<SupplierRestriction[]>(`/suppliers/${supplierId}/restrictions`);

export const saveRestrictions = (
  supplierId: string,
  restrictions: SupplierRestriction[],
) =>
  apiRequest<SupplierRestriction[]>(`/suppliers/${supplierId}/restrictions`, {
    method: "PUT",
    body: { restrictions },
  });
