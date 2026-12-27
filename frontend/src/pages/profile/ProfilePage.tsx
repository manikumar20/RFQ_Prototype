import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/auth/useAuth";
import { Field, PageStatus } from "@/components/feedback/PageStatus";
import { usePageTitle } from "@/components/layout/PageTitle";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MAIL_CONNECT_PARAMS, MAIL_CONNECT_RESULTS } from "@/constants/mail";
import { ROLE_LABELS } from "@/constants/roles";
import { ApiError } from "@/services/client";
import {
  disconnectMicrosoft,
  getMicrosoftConnectUrl,
  getMicrosoftStatus,
  type MicrosoftMailStatus,
} from "@/services/mailService";

const emptyStatus = (): MicrosoftMailStatus => ({
  connected: false,
  email: "",
  displayName: "",
  connectedAt: null,
});

export const ProfilePage = () => {
  usePageTitle("Profile");
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState<MicrosoftMailStatus>(emptyStatus());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      setStatus(await getMicrosoftStatus());
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to load Microsoft connection.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  useEffect(() => {
    const result = searchParams.get(MAIL_CONNECT_PARAMS.MICROSOFT);
    if (!result) return;
    if (result === MAIL_CONNECT_RESULTS.CONNECTED) {
      toast.success("Microsoft Outlook connected.");
    }
    if (result === MAIL_CONNECT_RESULTS.ERROR) {
      toast.error("Microsoft sign-in did not complete.");
    }
    searchParams.delete(MAIL_CONNECT_PARAMS.MICROSOFT);
    setSearchParams(searchParams, { replace: true });
    void loadStatus();
  }, [searchParams, setSearchParams]);

  const onConnect = async () => {
    setBusy(true);
    try {
      const { url } = await getMicrosoftConnectUrl();
      window.location.assign(url);
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Unable to start Microsoft sign-in.",
      );
      setBusy(false);
    }
  };

  const onDisconnect = async () => {
    setBusy(true);
    try {
      await disconnectMicrosoft();
      setStatus(emptyStatus());
      toast.success("Microsoft Outlook disconnected.");
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Unable to disconnect Microsoft.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardContent className="grid gap-4 pt-6 md:grid-cols-2">
          <Field id="profileName" label="Name">
            <Input id="profileName" value={user?.name ?? ""} readOnly />
          </Field>
          <Field id="profileEmail" label="Email">
            <Input id="profileEmail" value={user?.email ?? ""} readOnly />
          </Field>
          <Field id="profileRole" label="Role">
            <Input
              id="profileRole"
              value={user ? ROLE_LABELS[user.role] : ""}
              readOnly
            />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div>
            <p className="text-sm font-medium">Microsoft Outlook</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Connect your mailbox to send supplier enquiries and read their
              replies.
            </p>
          </div>
          <PageStatus loading={loading} error={error} />
          {!loading && status.connected ? (
            <div className="space-y-3">
              <p className="text-sm">
                Connected as{" "}
                <span className="font-medium">
                  {status.displayName || status.email}
                </span>
                {status.email ? ` (${status.email})` : ""}.
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void onDisconnect()}
              >
                Disconnect
              </Button>
            </div>
          ) : null}
          {!loading && !status.connected ? (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void onConnect()}
            >
              {busy ? "Connecting…" : "Connect Microsoft"}
            </Button>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
};
