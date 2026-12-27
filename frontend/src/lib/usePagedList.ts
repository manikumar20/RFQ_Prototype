import { useEffect, useState } from "react";
import { RFQ_PAGE_SIZE } from "@/constants/rfq";
import { ApiError } from "@/services/client";
import type { PagedListResponse } from "@/types/rfq";

type UsePagedListArgs<T> = {
  load: (page: number, pageSize: number) => Promise<PagedListResponse<T>>;
  errorMessage: string;
  resetDeps?: unknown[];
};

export const usePagedList = <T>({
  load,
  errorMessage,
  resetDeps = [],
}: UsePagedListArgs<T>) => {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(RFQ_PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [pageSize, ...resetDeps]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await load(page, pageSize);
        if (!cancelled) {
          setItems(data.items);
          setTotal(data.total);
        }
      } catch (err) {
        if (!cancelled) {
          setItems([]);
          setTotal(0);
          setError(err instanceof ApiError ? err.message : errorMessage);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [page, pageSize, ...resetDeps]);

  return {
    items,
    total,
    page,
    pageSize,
    setPage,
    setPageSize,
    loading,
    error,
  };
};
