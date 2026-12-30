import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { runMigrations } from "../config/runMigrations.js";
import { checkDatabaseConnection, closeDatabase } from "./db/_shared/index.js";
import { encryptStoredTokens } from "./db/mail/tokenStore.js";
import { requireTokenKey } from "./utils/crypto/tokenCipher.js";
import { resumeInterruptedExtractions } from "./services/rfq/rfqService.js";
import { startDraftCleanup } from "./services/rfq/draftCleanup.js";
import { startMailPoller } from "./services/mail/mailPoller.js";
import { startOutboxWorker } from "./services/mail/outboxWorker.js";
import { startRfqIntakePoller } from "./services/mail/intakePoller.js";

const startServer = async () => {
  // Checked before the database is touched: no key means no changes.
  requireTokenKey();
  const isDatabaseConnected = await checkDatabaseConnection();

  if (!isDatabaseConnected) {
    console.error(
      "Unable to connect to PostgreSQL. Check DATABASE_URL and ensure the database is running.",
    );
    process.exit(1);
  }

  await runMigrations();
  const encrypted = await encryptStoredTokens();
  if (encrypted) console.info(`Encrypted ${encrypted} stored mail token(s).`);
  const interrupted = await resumeInterruptedExtractions();
  if (interrupted.resumed || interrupted.failed) {
    console.info(
      `Interrupted extractions: ${interrupted.resumed} restarted, ${interrupted.failed} failed.`,
    );
  }

  const app = createApp();
  const server = app.listen(env.port, (error) => {
    if (error) {
      console.error("Failed to start server:", error.message);
      process.exit(1);
    }
    console.log(`RFQ Automation API listening on http://localhost:${env.port}`);
  });
  const stopDraftCleanup = startDraftCleanup();
  const stopMailPoller = startMailPoller();
  const stopOutboxWorker = startOutboxWorker();
  const stopRfqIntakePoller = startRfqIntakePoller();

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    stopDraftCleanup();
    stopMailPoller();
    stopOutboxWorker();
    stopRfqIntakePoller();
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
};

startServer().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
