import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../src/config/env.js";
import { closeDatabase, getPool } from "../src/db/_shared/client.js";
import { markAllApplied } from "./runMigrations.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = path.join(__dirname, "schema");
const RESET = process.argv.includes("--reset");

const databaseNameFromUrl = (databaseUrl: string) => {
  try {
    return new URL(databaseUrl).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
};

const resetTables = async () => {
  const dbName = databaseNameFromUrl(env.databaseUrl);
  if (!/_test$/.test(dbName)) {
    throw new Error(
      `REFUSED: --reset will not run against "${dbName}".\n` +
        `This project's dev DB is never wiped. Only databases whose name ends in "_test" can be reset.\n` +
        `If you need a schema change, append to the current release file under config/migrations/releases/ and run \`npm run db:migrate\`.`,
    );
  }

  await getPool().query(
    `DROP TABLE IF EXISTS
       awards,
       evaluations,
       fx_rates,
       quote_lines,
       quotes,
       outbox_actions,
       reply_attachments,
       reply_triage,
       rfq_enquiry_versions,
       approval_decisions,
       approval_tasks,
       approval_policies,
       supplier_eligibility_results,
       audit_events,
       ai_calls,
       rfq_field_evidence,
       rfq_tasks,
       rfq_source_snapshots,
       supplier_certificates,
       supplier_restrictions,
       rfq_status_events,
       rfq_activity_logs,
       rfq_intake_emails,
       rfq_intake_mailbox,
       rfq_supplier_enquiry_replies,
       rfq_supplier_enquiry_items,
       rfq_supplier_enquiries,
       user_microsoft_accounts,
       rfq_line_item_supplier_matches,
       rfq_line_item_product_matches,
       product_manufacturers,
       product_suppliers,
       rfq_documents,
       rfq_line_items,
       line_item_template_fields,
       line_item_templates,
       customer_material_codes,
       supplier_categories,
       supplier_manufacturers,
       products,
       suppliers,
       manufacturers,
       rfqs,
       auth_users,
       roles,
       mock_mail_outbox,
       schema_migrations
     CASCADE;
     DROP SEQUENCE IF EXISTS rfq_internal_id;`,
  );
  console.log(`✓ existing tables dropped in ${dbName} (--reset)`);
};

const applySchemaFiles = async () => {
  const files = (await fs.readdir(SCHEMA_DIR))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const sql = await fs.readFile(path.join(SCHEMA_DIR, file), "utf8");
    await getPool().query(sql);
    console.log(`  ✓ ${file}`);
  }
};

const run = async () => {
  if (RESET) await resetTables();
  console.log("Applying schema…");
  await applySchemaFiles();
  await markAllApplied();
  await closeDatabase();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
