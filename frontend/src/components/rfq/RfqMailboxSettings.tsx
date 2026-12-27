import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronDown, RefreshCw, Settings, X } from "lucide-react";
import { toast } from "sonner";
import { PageStatus } from "@/components/feedback/PageStatus";
import { PageHeaderActions } from "@/components/layout/PageTitle";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MAIL_CONNECT_PARAMS,
  MAIL_CONNECT_RESULTS,
  RFQ_MAILBOX_ORIGINS,
  RFQ_MAILBOX_PROVIDERS,
} from "@/constants/mail";
import { toDateTimeDisplay } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { ApiError } from "@/services/client";
import {
  checkRfqMailboxNow,
  disconnectRfqMailbox,
  getRfqMailboxConnectUrl,
  getRfqMailboxStatus,
  type RfqIntakeCounts,
  type RfqIntakeStatus,
  type RfqMailboxProvider,
  type RfqMailboxStatus,
} from "@/services/mailService";

const PROVIDER_LABELS: Record<RfqMailboxProvider, string> = {
  [RFQ_MAILBOX_PROVIDERS.MICROSOFT]: "Microsoft 365",
  [RFQ_MAILBOX_PROVIDERS.GMAIL]: "Gmail",
};

const MicrosoftLogo = () => (
  <svg viewBox="0 0 21 21" aria-hidden="true">
    <path fill="#F25022" d="M1 1h9v9H1z" />
    <path fill="#7FBA00" d="M11 1h9v9h-9z" />
    <path fill="#00A4EF" d="M1 11h9v9H1z" />
    <path fill="#FFB900" d="M11 11h9v9h-9z" />
  </svg>
);

const GoogleLogo = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true">
    <path
      fill="#FFC107"
      d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"
    />
    <path
      fill="#FF3D00"
      d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
    />
    <path
      fill="#4CAF50"
      d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
    />
    <path
      fill="#1976D2"
      d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"
    />
  </svg>
);

const PROVIDER_LOGOS: Record<RfqMailboxProvider, () => ReactNode> = {
  [RFQ_MAILBOX_PROVIDERS.MICROSOFT]: MicrosoftLogo,
  [RFQ_MAILBOX_PROVIDERS.GMAIL]: GoogleLogo,
};

const RESULT_LABELS: Record<RfqIntakeStatus, string> = {
  CREATED: "RFQ created",
  EXISTING: "Already exists",
  SKIPPED: "Skipped",
  FAILED: "Failed",
};

const countsSummary = (counts: RfqIntakeCounts) => {
  const parts = (Object.keys(RESULT_LABELS) as RfqIntakeStatus[])
    .filter((status) => counts[status])
    .map(
      (status) => `${counts[status]} ${RESULT_LABELS[status].toLowerCase()}`,
    );
  return parts.length ? parts.join(", ") : "No new emails";
};

const INDICATOR_TONE = {
  ok: {
    dot: "bg-green-500",
    badge:
      "bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-200",
  },
  warn: {
    dot: "bg-amber-500",
    badge:
      "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
  },
  error: {
    dot: "bg-red-500",
    badge: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200",
  },
  off: {
    dot: "bg-zinc-400",
    badge: "bg-zinc-200 text-zinc-700 dark:bg-zinc-500/25 dark:text-zinc-200",
  },
} as const;

/** label: header button; short: badge inside the popup. */
const indicatorFor = (
  status: RfqMailboxStatus | null,
  statusError: string | null,
) => {
  if (statusError) {
    return {
      tone: INDICATOR_TONE.off,
      label: "Mailbox Unavailable",
      short: "Unavailable",
    };
  }
  if (!status) {
    return {
      tone: INDICATOR_TONE.off,
      label: "Checking Mailbox…",
      short: "Loading",
    };
  }
  if (!status.connected) {
    return {
      tone: INDICATOR_TONE.off,
      label: "Mailbox Not Connected",
      short: "Not connected",
    };
  }
  if (status.needsReconnect) {
    return {
      tone: INDICATOR_TONE.error,
      label: "Reconnect Mailbox",
      short: "Reconnect needed",
    };
  }
  if (status.lastError) {
    return {
      tone: INDICATOR_TONE.warn,
      label: "Mailbox Check Failed",
      short: "Check failed",
    };
  }
  return {
    tone: INDICATOR_TONE.ok,
    label: "Mailbox Connected",
    short: "Connected",
  };
};

type RfqMailboxSettingsProps = {
  /** Called after a manual check so the RFQ list can pick up new RFQs. */
  onChecked: () => void;
};

/**
 * Common RFQ mailbox (Super Admin): status and settings icon at the top right
 * of Incoming RFQs, with connect / switch / disconnect / check now in a popup.
 * The server also checks the mailbox on its own every pollIntervalMinutes.
 */
export const RfqMailboxSettings = ({ onChecked }: RfqMailboxSettingsProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<RfqMailboxStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  // Only switching replaces a mailbox, so only switching asks first.
  const [confirmSwitch, setConfirmSwitch] = useState<RfqMailboxProvider | null>(
    null,
  );
  const confirming = confirmDisconnect || confirmSwitch !== null;

  const loadStatus = async () => {
    setStatusError(null);
    try {
      setStatus(await getRfqMailboxStatus());
    } catch (err) {
      setStatusError(
        err instanceof ApiError
          ? err.message
          : "Unable to load the RFQ mailbox.",
      );
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  // Back from the provider sign-in.
  useEffect(() => {
    const result = searchParams.get(MAIL_CONNECT_PARAMS.MAILBOX);
    if (!result) return;
    if (result === MAIL_CONNECT_RESULTS.CONNECTED) {
      toast.success("RFQ mailbox connected.");
    }
    if (result === MAIL_CONNECT_RESULTS.ERROR) {
      toast.error("Mailbox sign-in did not complete.");
    }
    searchParams.delete(MAIL_CONNECT_PARAMS.MAILBOX);
    setSearchParams(searchParams, { replace: true });
    setOpen(true);
    void loadStatus();
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy && !confirming) setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, confirming]);

  const onConnect = async (provider: RfqMailboxProvider) => {
    setBusy(true);
    try {
      const { url } = await getRfqMailboxConnectUrl(provider);
      window.location.assign(url);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to start the sign-in.",
      );
      setBusy(false);
      setConfirmSwitch(null);
    }
  };

  const onCheckNow = async () => {
    setBusy(true);
    setChecking(true);
    try {
      const { counts } = await checkRfqMailboxNow();
      toast.success(countsSummary(counts));
      onChecked();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to check the mailbox.",
      );
    } finally {
      setBusy(false);
      setChecking(false);
      void loadStatus();
    }
  };

  const onDisconnect = async () => {
    setBusy(true);
    try {
      await disconnectRfqMailbox();
      toast.success("RFQ mailbox disconnected.");
      setConfirmDisconnect(false);
      await loadStatus();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to disconnect.",
      );
    } finally {
      setBusy(false);
    }
  };

  const providers = Object.keys(PROVIDER_LABELS) as RfqMailboxProvider[];
  // Providers the server has no sign-in configured for are left out.
  const readyProviders = providers.filter((provider) =>
    Boolean(status?.providers[provider]),
  );
  const indicator = indicatorFor(status, statusError);
  const canDisconnect = status?.origin === RFQ_MAILBOX_ORIGINS.SETTINGS;

  const lastCheck = !status?.connected
    ? null
    : status.lastError && !status.needsReconnect
      ? { error: true, text: status.lastError }
      : status.lastCheckedAt
        ? {
            error: false,
            text: `${toDateTimeDisplay(status.lastCheckedAt)} · ${countsSummary(status.lastCounts)}`,
          }
        : { error: false, text: "Not checked yet" };

  const details: { label: string; value: ReactNode }[] = status?.connected
    ? [
        { label: "Mailbox", value: status.email },
        {
          label: "Provider",
          value: status.provider ? PROVIDER_LABELS[status.provider] : "—",
        },
        {
          label: "Connected by",
          value:
            status.origin === RFQ_MAILBOX_ORIGINS.ENV
              ? "Server configuration"
              : `${status.connectedByName || "Super Admin"}, ${toDateTimeDisplay(status.connectedAt)}`,
        },
        {
          label: "Auto-check",
          value: `Every ${status.pollIntervalMinutes} minutes`,
        },
        {
          label: "Last check",
          value: (
            <span className={lastCheck?.error ? "text-destructive" : undefined}>
              {lastCheck?.text}
            </span>
          ),
        },
      ]
    : [];

  const connectedBody = (
    <>
      <div className="space-y-3 px-5 py-4">
        {status?.needsReconnect ? (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Sign-in has expired. Reconnect to resume RFQ creation.
          </p>
        ) : null}
        <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2.5 text-sm">
          {details.map((row) => (
            <div key={row.label} className="contents">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="min-w-0 break-words font-medium">{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="flex items-center gap-2 border-t bg-muted/40 px-5 py-3">
        {canDisconnect ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={busy}
            onClick={() => setConfirmDisconnect(true)}
          >
            Disconnect
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          {readyProviders.length ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                >
                  {status?.needsReconnect ? "Reconnect" : "Switch mailbox"}
                  <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {readyProviders.map((provider) => {
                  const Logo = PROVIDER_LOGOS[provider];
                  return (
                    <DropdownMenuItem
                      key={provider}
                      className="gap-2 [&_svg]:size-4"
                      onSelect={() => setConfirmSwitch(provider)}
                    >
                      <Logo />
                      {PROVIDER_LABELS[provider]}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => void onCheckNow()}
          >
            <RefreshCw className={checking ? "animate-spin" : undefined} />
            {checking ? "Checking…" : "Check now"}
          </Button>
        </div>
      </div>
    </>
  );

  const connectBody = (
    <div className="space-y-2 px-5 py-4">
      {readyProviders.length ? (
        readyProviders.map((provider) => {
          const Logo = PROVIDER_LOGOS[provider];
          return (
            <Button
              key={provider}
              type="button"
              variant="outline"
              className="relative w-full"
              disabled={busy}
              onClick={() => void onConnect(provider)}
            >
              <span className="absolute left-4 flex">
                <Logo />
              </span>
              Sign in with {PROVIDER_LABELS[provider]}
            </Button>
          );
        })
      ) : (
        <p className="text-sm text-muted-foreground">
          No mail provider is configured on the server.
        </p>
      )}
    </div>
  );

  const switchLabel = confirmSwitch ? PROVIDER_LABELS[confirmSwitch] : "";

  return (
    <>
      <PageHeaderActions>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-haspopup="dialog"
          aria-label={`Mailbox settings: ${indicator.label}`}
          title="Mailbox settings"
          onClick={() => {
            setOpen(true);
            void loadStatus();
          }}
        >
          <span
            className={cn("size-2 shrink-0 rounded-full", indicator.tone.dot)}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">{indicator.label}</span>
          <Settings />
        </Button>
      </PageHeaderActions>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Close mailbox settings"
            onClick={() => {
              if (!busy) setOpen(false);
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rfq-mailbox-title"
            className="relative z-10 w-full max-w-md overflow-hidden rounded-xl border bg-card shadow-xl"
          >
            <div className="flex items-start gap-3 border-b px-5 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2
                    id="rfq-mailbox-title"
                    className="text-base font-semibold"
                  >
                    RFQ Mailbox
                  </h2>
                  {status ? (
                    <span
                      className={cn(
                        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                        indicator.tone.badge,
                      )}
                    >
                      {indicator.short}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {status?.connected
                    ? "Customer emails received here are created as RFQs."
                    : "Sign in with the shared mailbox that receives customer RFQs."}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-mr-2 -mt-1 size-8 shrink-0"
                aria-label="Close"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                <X />
              </Button>
            </div>
            {status ? (
              status.connected ? (
                connectedBody
              ) : (
                connectBody
              )
            ) : (
              <div className="px-5 py-4">
                <PageStatus loading={!statusError} error={statusError} />
              </div>
            )}
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmSwitch !== null}
        title={
          status?.needsReconnect
            ? `Reconnect with ${switchLabel}?`
            : `Switch to ${switchLabel}?`
        }
        description={
          status?.needsReconnect
            ? "Sign in with the shared RFQ mailbox to resume RFQ creation."
            : `This replaces ${status?.email ?? "the current mailbox"}. Existing RFQs are not affected.`
        }
        confirmLabel="Continue"
        pending={busy}
        onConfirm={() => {
          if (confirmSwitch) void onConnect(confirmSwitch);
        }}
        onCancel={() => {
          if (!busy) setConfirmSwitch(null);
        }}
      />
      <ConfirmDialog
        open={confirmDisconnect}
        title="Disconnect mailbox?"
        description="New emails will stop creating RFQs. Existing RFQs are not affected."
        confirmLabel="Disconnect"
        destructive
        pending={busy}
        onConfirm={() => void onDisconnect()}
        onCancel={() => {
          if (!busy) setConfirmDisconnect(false);
        }}
      />
    </>
  );
};
