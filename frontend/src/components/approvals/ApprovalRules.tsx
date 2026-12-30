import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { Field, PageStatus } from "@/components/feedback/PageStatus";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { APPROVAL_SCOPE_LABELS } from "@/constants/approvals";
import { ALL_ROLES, ROLE_LABELS, type UserRole } from "@/constants/roles";
import { approverLabel, errorMessage } from "@/lib/approvals";
import { listPolicies, removePolicy, savePolicy } from "@/services/approvalService";
import { listUsers } from "@/services/usersService";
import type { ApprovalPolicy, ApprovalScope } from "@/types/approvals";
import type { User } from "@/types/rfq";

const SELECT_CLASS = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
/** The server's largest page. */
const USERS_SHOWN = 100;

type Draft = {
  policyKey?: string;
  scope: ApprovalScope;
  category: string;
  minValue: string;
  maxValue: string;
  currency: string;
  /** "role:2" or "user:15". */
  approver: string;
};

const EMPTY: Draft = {
  scope: "SHORTLIST",
  category: "",
  minValue: "",
  maxValue: "",
  currency: "",
  approver: "role:2",
};

const draftOf = (rule: ApprovalPolicy): Draft => ({
  policyKey: rule.policyKey,
  scope: rule.scope,
  category: rule.category,
  minValue: rule.minValue === null ? "" : String(rule.minValue),
  maxValue: rule.maxValue === null ? "" : String(rule.maxValue),
  currency: rule.currency,
  approver:
    rule.approverUserId !== null ? `user:${rule.approverUserId}` : `role:${rule.approverRole}`,
});

const bandText = (rule: ApprovalPolicy) => {
  if (rule.minValue === null && rule.maxValue === null) return "Any value";
  const from = rule.minValue === null ? "" : `from ${rule.minValue}`;
  const to = rule.maxValue === null ? "" : `below ${rule.maxValue}`;
  return `${[from, to].filter(Boolean).join(" ")} ${rule.currency}`;
};

export const ApprovalRules = () => {
  const [rules, setRules] = useState<ApprovalPolicy[] | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<ApprovalPolicy | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listPolicies()
      .then((data) => setRules(data.items))
      .catch((err: unknown) => setError(errorMessage(err, "Unable to load the rules.")));
    listUsers({ pageSize: USERS_SHOWN })
      .then((data) => setUsers(data.items))
      .catch(() => setUsers([]));
  }, []);

  const run = async (action: () => ReturnType<typeof listPolicies>, message: string) => {
    setBusy(true);
    try {
      setRules((await action()).items);
      setDraft(null);
      setRemoving(null);
      toast.success(message);
    } catch (err) {
      toast.error(errorMessage(err, "Unable to save the rule."));
    } finally {
      setBusy(false);
    }
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    const { approver, minValue, maxValue, ...rest } = draft;
    const [kind, id] = approver.split(":");
    const amount = (text: string) => (text.trim() ? Number(text) : null);
    void run(
      () =>
        savePolicy({
          ...rest,
          minValue: amount(minValue),
          maxValue: amount(maxValue),
          approverRole: kind === "role" ? (Number(id) as UserRole) : null,
          approverUserId: kind === "user" ? Number(id) : null,
        }),
      "Rule saved.",
    );
  };
  const set = (patch: Partial<Draft>) => setDraft((current) => current && { ...current, ...patch });

  if (!rules) return <PageStatus loading={!error} error={error} />;
  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">
        Without a rule, nothing can be approved. A category rule goes before a general one. A higher
        role may always decide, but nobody can approve their own work. A change applies to new
        requests.
      </p>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[760px]">
          <thead>
            <tr className="border-b text-left font-bold">
              <th className="px-3 py-2">For</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2">Value</th>
              <th className="px-3 py-2">Approver</th>
              <th className="px-3 py-2">Version</th>
              <th className="px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rules.map((rule) => (
              <tr key={rule.id}>
                <td className="px-3 py-2">
                  {APPROVAL_SCOPE_LABELS[rule.scope]}
                  {rule.isPlaceholder ? (
                    <span className="ml-2 text-xs font-medium text-amber-700 dark:text-amber-300">
                      Placeholder, please confirm
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2">{rule.category || "Every category"}</td>
                <td className="px-3 py-2">{bandText(rule)}</td>
                <td className="px-3 py-2">{approverLabel(rule)}</td>
                <td className="px-3 py-2">{rule.version}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => setDraft(draftOf(rule))}>
                      Change
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setRemoving(rule)}>
                      Remove
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {draft ? (
        <form className="grid max-w-3xl gap-3 rounded-md border p-3 sm:grid-cols-3" onSubmit={save}>
          <Field id="rule-scope" label="For">
            <select
              id="rule-scope"
              className={SELECT_CLASS}
              value={draft.scope}
              disabled={Boolean(draft.policyKey)}
              onChange={(event) =>
                set({
                  scope: event.target.value as ApprovalScope,
                  minValue: "",
                  maxValue: "",
                  currency: "",
                })
              }
            >
              {Object.entries(APPROVAL_SCOPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field id="rule-category" label="Category (empty: every one)">
            <Input id="rule-category" value={draft.category} onChange={(event) => set({ category: event.target.value })} />
          </Field>
          <Field id="rule-approver" label="Approver">
            <select
              id="rule-approver"
              className={SELECT_CLASS}
              value={draft.approver}
              onChange={(event) => set({ approver: event.target.value })}
            >
              <optgroup label="Role">
                {ALL_ROLES.map((role) => (
                  <option key={role} value={`role:${role}`}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Person">
                {users.map((user) => (
                  <option key={user.id} value={`user:${user.id}`}>
                    {user.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </Field>
          {draft.scope === "AWARD" ? (
            <>
              <Field id="rule-min" label="From value">
                <Input id="rule-min" type="number" min="0" step="any" value={draft.minValue} onChange={(event) => set({ minValue: event.target.value })} />
              </Field>
              <Field id="rule-max" label="Below value">
                <Input id="rule-max" type="number" min="0" step="any" value={draft.maxValue} onChange={(event) => set({ maxValue: event.target.value })} />
              </Field>
              <Field id="rule-currency" label="Currency">
                <Input id="rule-currency" maxLength={3} value={draft.currency} onChange={(event) => set({ currency: event.target.value.toUpperCase() })} />
              </Field>
            </>
          ) : null}
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" disabled={busy}>
              Save rule
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="outline" onClick={() => setDraft(EMPTY)}>
          Add rule
        </Button>
      )}
      <ConfirmDialog
        open={removing !== null}
        title="Remove this rule?"
        description="Work it covered cannot be approved until another rule covers it. Requests that are already open keep the rule they were sent with."
        confirmLabel="Remove"
        destructive
        pending={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={() => void run(() => removePolicy(removing!.policyKey), "Rule removed.")}
      />
    </div>
  );
};
