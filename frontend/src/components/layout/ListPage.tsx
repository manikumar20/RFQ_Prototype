import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { TablePagination } from "@/components/ui/table-pagination";

type ListPageProps = {
  toolbar: ReactNode;
  children: ReactNode;
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
};

export const ListPage = ({
  toolbar,
  children,
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: ListPageProps) => (
  <div className="flex min-h-0 flex-1 flex-col gap-3">
    {toolbar}
    <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <CardContent className="flex min-h-0 flex-1 flex-col p-0">
        <div className="relative flex min-h-0 flex-1 flex-col overflow-auto">
          {children}
        </div>
      </CardContent>
    </Card>
    <TablePagination
      page={page}
      pageSize={pageSize}
      total={total}
      onPageChange={onPageChange}
      onPageSizeChange={onPageSizeChange}
    />
  </div>
);
