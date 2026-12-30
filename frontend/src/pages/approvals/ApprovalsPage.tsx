import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/auth/useAuth";
import { ApprovalCard } from "@/components/approvals/ApprovalCard";
import { ApprovalRules } from "@/components/approvals/ApprovalRules";
import { PageStatus } from "@/components/feedback/PageStatus";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { USER_ROLES } from "@/constants/roles";
import { errorMessage } from "@/lib/approvals";
import { listApprovals } from "@/services/approvalService";
import type { ApprovalTask, ApprovalView } from "@/types/approvals";

const VIEWS: { id: ApprovalView; label: string; empty: string }[] = [
  { id: "waiting", label: "Waiting for me", empty: "Nothing is waiting for your approval." },
  { id: "requested", label: "My requests", empty: "You have not asked for any approval." },
  { id: "decided", label: "Decided by me", empty: "You have not decided anything yet." },
];
const RULES = "rules";

export const ApprovalsPage = () => {
  const { user } = useAuth();
  const [tab, setTab] = useState<string>("waiting");
  const [items, setItems] = useState<ApprovalTask[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const view = VIEWS.find((entry) => entry.id === tab);

  const load = useCallback(async () => {
    if (tab === RULES) return;
    try {
      setItems((await listApprovals(tab as ApprovalView)).items);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Unable to load the approvals."));
    }
  }, [tab]);
  useEffect(() => {
    setItems(null);
    void load();
  }, [load]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Tabs
        value={tab}
        items={[
          ...VIEWS,
          ...(user?.role === USER_ROLES.SUPER_ADMIN ? [{ id: RULES, label: "Rules" }] : []),
        ]}
        onChange={setTab}
      />
      <Card className="min-h-0 flex-1 overflow-auto">
        <CardContent className="space-y-3 p-3">
          {view ? (
            <>
              <PageStatus
                loading={!items && !error}
                error={error}
                empty={items?.length === 0 ? view.empty : null}
              />
              {items?.map((task) => (
                <ApprovalCard key={task.id} task={task} linkToRfq onDecided={() => void load()} />
              ))}
            </>
          ) : (
            <ApprovalRules />
          )}
        </CardContent>
      </Card>
    </div>
  );
};
