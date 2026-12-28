import { type FormEvent, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RFQ_PAGE_SIZE_OPTIONS } from "@/constants/rfq";
import { cn } from "@/lib/utils";

type TablePaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
};

const pageRange = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

const paginationItems = (
  current: number,
  totalPages: number,
): Array<number | "ellipsis"> => {
  if (totalPages <= 7) return pageRange(1, totalPages);
  if (current <= 3) {
    return [
      ...pageRange(1, 3),
      "ellipsis",
      ...pageRange(totalPages - 2, totalPages),
    ];
  }
  if (current >= totalPages - 2) {
    return [
      ...pageRange(1, 3),
      "ellipsis",
      ...pageRange(totalPages - 2, totalPages),
    ];
  }
  return [
    1,
    "ellipsis",
    current - 1,
    current,
    current + 1,
    "ellipsis",
    totalPages,
  ];
};

export const TablePagination = ({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: TablePaginationProps) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const [gotoPage, setGotoPage] = useState(String(page));

  useEffect(() => {
    setGotoPage(String(page));
  }, [page]);

  const goToEnteredPage = () => {
    const next = Number(gotoPage);
    if (!Number.isInteger(next) || next < 1) {
      setGotoPage(String(page));
      return;
    }
    onPageChange(Math.min(next, totalPages));
  };

  const onGotoSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    goToEnteredPage();
  };

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <Select
          value={String(pageSize)}
          onValueChange={(value) => onPageSizeChange(Number(value))}
        >
          <SelectTrigger className="h-8 w-[4.5rem]" aria-label="Items per page">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RFQ_PAGE_SIZE_OPTIONS.map((option) => (
              <SelectItem key={option} value={String(option)}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground">Items per page</span>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          className="size-8 p-0"
          disabled={page <= 1}
          aria-label="Previous page"
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft />
        </Button>
        {paginationItems(page, totalPages).map((item, index) =>
          item === "ellipsis" ? (
            <span
              key={`ellipsis-${index}`}
              className="px-1 text-sm text-muted-foreground"
            >
              …
            </span>
          ) : (
            <Button
              key={item}
              type="button"
              variant={item === page ? "default" : "ghost"}
              className="size-8 rounded-full p-0"
              aria-current={item === page ? "page" : undefined}
              onClick={() => onPageChange(item)}
            >
              {item}
            </Button>
          ),
        )}
        <Button
          type="button"
          variant="ghost"
          className="size-8 p-0"
          disabled={page >= totalPages || total === 0}
          aria-label="Next page"
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>

      <form
        className={cn(
          "flex items-center gap-2",
          totalPages === 1 && "max-sm:hidden",
        )}
        onSubmit={onGotoSubmit}
      >
        <label className="text-sm text-muted-foreground" htmlFor="goto-page">
          Go to page
        </label>
        <Input
          id="goto-page"
          className="h-8 w-12 px-2 text-center"
          value={gotoPage}
          onChange={(event) => setGotoPage(event.target.value)}
          onBlur={goToEnteredPage}
          inputMode="numeric"
        />
      </form>
    </div>
  );
};
