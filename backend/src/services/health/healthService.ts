import { env } from "../../config/env.js";
import { checkDatabaseConnection } from "../../db/_shared/index.js";

export const getHealthStatus = async () => {
  const isDatabaseConnected = await checkDatabaseConnection();

  return {
    ok: isDatabaseConnected,
    status: isDatabaseConnected ? "ok" : "degraded",
    service: "rfq-automation-be",
    database: isDatabaseConnected ? "connected" : "disconnected",
    ai: env.aiMode,
    mail: env.mailMode,
    node: process.version,
    timestamp: new Date().toISOString(),
  };
};
