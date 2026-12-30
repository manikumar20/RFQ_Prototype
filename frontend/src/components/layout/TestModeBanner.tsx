import { useEffect, useState } from "react";
import { apiRequest } from "@/services/client";

type Health = { ai: "mock" | "live"; mail: "mock" | "live" };

export const TestModeBanner = () => {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    apiRequest<Health>("/health")
      .then(setHealth)
      .catch(() => undefined);
  }, []);

  if (!health) return null;
  const mailLive = health.mail === "live";
  return (
    <p className="border-b bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
      <strong>{mailLive ? "Real email is on:" : "Test mode:"}</strong>{" "}
      {mailLive
        ? "sent enquiries go to suppliers from your mailbox."
        : health.ai === "mock"
          ? "AI results and email are simulated. No email is sent."
          : "Email is simulated. No email is sent."}
      {mailLive && health.ai === "mock" ? " AI results are simulated." : ""}
    </p>
  );
};
