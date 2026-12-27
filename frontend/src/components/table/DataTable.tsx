import type { KeyboardEvent, ReactNode } from "react";
import { PageStatus } from "@/components/feedback/PageStatus";
import { TableSkeletonRows } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const TableHead = ({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) => (
  <th
    className={cn(
      "h-11 px-4 text-left text-sm font-medium whitespace-nowrap text-muted-foreground",
      className,
    )}
  >
    {children}
  </th>
);

export const TableCell = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <td className={cn("h-12 px-4 align-middle text-sm", className)}>
    {children}
  </td>
);

export const ClickableRow = ({
  onActivate,
  children,
  className,
}: {
  onActivate: () => void;
  children: ReactNode;
  className?: string;
}) => {
  const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onActivate();
    }
  };

  return (
    <tr
      className={cn(
        "cursor-pointer border-t border-border hover:bg-muted/40",
        className,
      )}
      tabIndex={0}
      onClick={onActivate}
      onKeyDown={onKeyDown}
    >
      {children}
    </tr>
  );
};

type DataTableProps = {
  headers: ReactNode;
  columnCount: number;
  loading: boolean;
  error: string | null;
  empty: string;
  isEmpty: boolean;
  minWidthClass?: string;
  children: ReactNode;
};

export const DataTable = ({
  headers,
  columnCount,
  loading,
  error,
  empty,
  isEmpty,
  minWidthClass = "min-w-[720px]",
  children,
}: DataTableProps) => (
  <table
    className={cn(
      "w-full caption-bottom text-left text-sm",
      minWidthClass,
      !loading && isEmpty ? "h-full" : "",
    )}
  >
    <thead className="sticky top-0 z-10 bg-muted">
      <tr>{headers}</tr>
    </thead>
    <tbody>
      {loading ? (
        <TableSkeletonRows columns={columnCount} />
      ) : isEmpty ? (
        <tr className="h-full">
          <td colSpan={columnCount} className="h-full p-0">
            <div className="flex h-full min-h-[16rem] items-center justify-center text-center">
              <PageStatus error={error} empty={!error ? empty : null} />
            </div>
          </td>
        </tr>
      ) : (
        children
      )}
    </tbody>
  </table>
);
