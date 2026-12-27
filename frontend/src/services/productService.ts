import { apiRequest } from "@/services/client";
import { listQueryString, type ListQuery } from "@/services/listQuery";
import type { PagedListResponse, Product, ProductInput } from "@/types/rfq";

export const listProducts = (query?: ListQuery) =>
  apiRequest<PagedListResponse<Product>>(`/products?${listQueryString(query)}`);

export const getProduct = (productId: string) =>
  apiRequest<Product>(`/products/${productId}`);

export const createProduct = (input: ProductInput) =>
  apiRequest<Product>("/products", { method: "POST", body: input });

export const updateProduct = (productId: string, input: ProductInput) =>
  apiRequest<Product>(`/products/${productId}`, {
    method: "PATCH",
    body: input,
  });

export const deleteProduct = (productId: string) =>
  apiRequest<void>(`/products/${productId}`, { method: "DELETE" });
