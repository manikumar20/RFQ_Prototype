import { cn } from "@/lib/utils";

type SkeletonProps = {
  className?: string;
};

export const Skeleton = ({ className }: SkeletonProps) => (
  <div
    className={cn("animate-shimmer h-4 rounded-md", className)}
    aria-hidden
  />
);

type TableSkeletonRowsProps = {
  columns: number;
  rows?: number;
};

export const TableSkeletonRows = ({
  columns,
  rows = 8,
}: TableSkeletonRowsProps) => (
  <>
    {Array.from({ length: rows }, (_, rowIndex) => (
      <tr key={rowIndex} className="border-t border-border">
        {Array.from({ length: columns }, (_, colIndex) => (
          <td key={colIndex} className="h-12 px-4">
            <Skeleton
              className={
                colIndex === 0
                  ? "h-4 w-12"
                  : colIndex % 3 === 0
                    ? "h-4 w-24"
                    : "h-4 w-full max-w-[11rem]"
              }
            />
          </td>
        ))}
      </tr>
    ))}
  </>
);

type FormSkeletonProps = {
  fields?: number;
};

export const FormSkeleton = ({ fields = 6 }: FormSkeletonProps) => (
  <div
    className="grid gap-4 md:grid-cols-2"
    aria-busy="true"
    aria-label="Loading"
  >
    {Array.from({ length: fields }, (_, index) => (
      <div
        key={index}
        className={
          index >= fields - 1 ? "space-y-2 md:col-span-2" : "space-y-2"
        }
      >
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-10 w-full" />
      </div>
    ))}
  </div>
);
