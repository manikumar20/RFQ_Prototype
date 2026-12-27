import { apiRequest } from "@/services/client";
import { RFQ_PAGE_SIZE } from "@/constants/rfq";
import type {
  ListResponse,
  PagedListResponse,
  User,
  UserInput,
} from "@/types/rfq";

export type UserListQuery = {
  q?: string;
  page?: number;
  pageSize?: number;
};

const userListQueryString = (query?: UserListQuery) => {
  const params = new URLSearchParams();
  if (query?.q) params.set("q", query.q);
  params.set("page", String(query?.page ?? 1));
  params.set("pageSize", String(query?.pageSize ?? RFQ_PAGE_SIZE));
  return params.toString();
};

export const listUsers = (query?: UserListQuery) =>
  apiRequest<PagedListResponse<User>>(`/users?${userListQueryString(query)}`);

export const listAssignableUsers = () =>
  apiRequest<ListResponse<User>>("/users/assignable");

export const listUsersPaged = (query?: UserListQuery) => listUsers(query);

export const getUser = (userId: string) =>
  apiRequest<User>(`/users/${userId}`);

export const createUser = (input: UserInput) =>
  apiRequest<User>("/users", { method: "POST", body: input });

export const updateUser = (userId: string, input: UserInput) =>
  apiRequest<User>(`/users/${userId}`, {
    method: "PATCH",
    body: input,
  });

export const deleteUser = (userId: string) =>
  apiRequest<void>(`/users/${userId}`, { method: "DELETE" });
