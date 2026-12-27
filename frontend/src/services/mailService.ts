import { apiRequest } from "@/services/client";
import type {
  RfqIntakeStatus,
  RfqMailboxOrigin,
  RfqMailboxProvider,
} from "@/constants/mail";

export type { RfqIntakeStatus, RfqMailboxProvider };

export type MicrosoftMailStatus = {
  connected: boolean;
  email: string;
  displayName: string;
  connectedAt: string | null;
};

export const getMicrosoftStatus = () =>
  apiRequest<MicrosoftMailStatus>("/mail/microsoft/status");

export const getMicrosoftConnectUrl = () =>
  apiRequest<{ url: string }>("/mail/microsoft/connect");

export const disconnectMicrosoft = () =>
  apiRequest<void>("/mail/microsoft", { method: "DELETE" });

export type RfqIntakeCounts = Partial<Record<RfqIntakeStatus, number>>;

export type RfqMailboxStatus = {
  connected: boolean;
  origin: RfqMailboxOrigin | null;
  provider: RfqMailboxProvider | "";
  email: string;
  displayName: string;
  connectedAt: string | null;
  connectedByName: string;
  lastCheckedAt: string | null;
  lastError: string;
  needsReconnect: boolean;
  lastCounts: RfqIntakeCounts;
  /** How often the server checks the mailbox on its own. */
  pollIntervalMinutes: number;
  providers: Record<RfqMailboxProvider, boolean>;
};

export const getRfqMailboxStatus = () =>
  apiRequest<RfqMailboxStatus>("/mail/rfq-mailbox");

export const getRfqMailboxConnectUrl = (provider: RfqMailboxProvider) =>
  apiRequest<{ url: string }>(`/mail/rfq-mailbox/connect/${provider}`);

export const disconnectRfqMailbox = () =>
  apiRequest<void>("/mail/rfq-mailbox", { method: "DELETE" });

export const checkRfqMailboxNow = () =>
  apiRequest<{ counts: RfqIntakeCounts }>("/mail/rfq-mailbox/check", {
    method: "POST",
  });
