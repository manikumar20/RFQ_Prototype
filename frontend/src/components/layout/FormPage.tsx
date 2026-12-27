import { useState, type FormEvent, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { PageActions, PageStatus } from "@/components/feedback/PageStatus";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormSkeleton } from "@/components/ui/skeleton";

type FormPageProps = {
  onSubmit: () => void | Promise<void>;
  onDelete?: () => void | Promise<void>;
  isEdit?: boolean;
  entityLabel?: string;
  actions: ReactNode;
  loading?: boolean;
  error?: string | null;
  skeletonFields?: number;
  submitting?: boolean;
  deleting?: boolean;
  children: ReactNode;
};

export const FormPage = ({
  onSubmit,
  onDelete,
  isEdit = false,
  entityLabel = "record",
  actions,
  loading = false,
  error = null,
  skeletonFields = 6,
  submitting = false,
  deleting = false,
  children,
}: FormPageProps) => {
  const [confirm, setConfirm] = useState<"save" | "delete" | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isEdit) {
      setConfirm("save");
      return;
    }
    void onSubmit();
  };

  return (
    <>
      <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
        <PageActions className="justify-end">
          {isEdit && onDelete ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="bg-background text-destructive hover:bg-background hover:text-destructive"
              aria-label={`Delete ${entityLabel}`}
              disabled={submitting || deleting}
              onClick={() => setConfirm("delete")}
            >
              <Trash2 />
            </Button>
          ) : null}
          {actions}
        </PageActions>
        <Card>
          <CardContent className="pt-6">
            {loading ? <FormSkeleton fields={skeletonFields} /> : null}
            <PageStatus error={error} />
            {!loading ? (
              <div className="grid gap-4 md:grid-cols-2">{children}</div>
            ) : null}
          </CardContent>
        </Card>
      </form>
      <ConfirmDialog
        open={confirm === "save"}
        title={`Save ${entityLabel}?`}
        description="Save your changes to this record."
        confirmLabel="Save"
        pending={submitting}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void onSubmit();
        }}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        title={`Delete ${entityLabel}?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        destructive
        pending={deleting}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void onDelete?.();
        }}
      />
    </>
  );
};
