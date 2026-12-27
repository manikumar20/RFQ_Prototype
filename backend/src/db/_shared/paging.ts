export type ListPagingQuery = {
  page?: number | string;
  pageSize?: number | string;
  q?: string;
  country?: string;
  status?: string;
};

export type PagedList<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

export const DEFAULT_PAGE_SIZE = 30;
export const MAX_PAGE_SIZE = 100;

export const pagingFromQuery = (query: ListPagingQuery) => {
  const pageValue = Number(query.page);
  const pageSizeValue = Number(query.pageSize);
  const page = Number.isInteger(pageValue) && pageValue > 0 ? pageValue : 1;
  const pageSize =
    Number.isInteger(pageSizeValue) && pageSizeValue > 0
      ? Math.min(pageSizeValue, MAX_PAGE_SIZE)
      : DEFAULT_PAGE_SIZE;
  return { page, pageSize, offset: (page - 1) * pageSize };
};
