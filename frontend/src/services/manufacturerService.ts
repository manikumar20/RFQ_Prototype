import { apiRequest } from "@/services/client";
import { listQueryString, type ListQuery } from "@/services/listQuery";
import type {
  Manufacturer,
  ManufacturerInput,
  PagedListResponse,
} from "@/types/rfq";

export const listManufacturers = (query?: ListQuery) =>
  apiRequest<PagedListResponse<Manufacturer>>(
    `/manufacturers?${listQueryString(query)}`,
  );

export const getManufacturer = (manufacturerId: string) =>
  apiRequest<Manufacturer>(`/manufacturers/${manufacturerId}`);

export const createManufacturer = (input: ManufacturerInput) =>
  apiRequest<Manufacturer>("/manufacturers", { method: "POST", body: input });

export const updateManufacturer = (
  manufacturerId: string,
  input: ManufacturerInput,
) =>
  apiRequest<Manufacturer>(`/manufacturers/${manufacturerId}`, {
    method: "PATCH",
    body: input,
  });

export const deleteManufacturer = (manufacturerId: string) =>
  apiRequest<void>(`/manufacturers/${manufacturerId}`, { method: "DELETE" });
