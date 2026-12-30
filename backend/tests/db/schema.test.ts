import { expect, it } from "vitest";
import { runMigrations } from "../../config/runMigrations.js";
import { encryptStoredTokens } from "../../src/db/mail/tokenStore.js";
import { getIntakeMailbox } from "../../src/db/mail/intakeDb.js";
import { recordAudit } from "../../src/db/audit/auditDb.js";
import { makeUser, sql } from "../setup/helpers.js";

const describeSchema = async () => ({
  columns: await sql(
    `SELECT table_name, column_name, data_type, numeric_scale, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name <> 'schema_migrations'
     ORDER BY table_name, column_name`,
  ),
  indexes: await sql(
    `SELECT indexname, indexdef FROM pg_indexes
     WHERE schemaname = 'public' AND tablename <> 'schema_migrations' ORDER BY indexname`,
  ),
  checks: await sql(
    `SELECT conrelid::regclass::text AS on_table, pg_get_constraintdef(oid) AS definition
     FROM pg_constraint
     WHERE connamespace = 'public'::regnamespace AND contype IN ('c', 'f')
       AND conrelid::regclass::text <> 'schema_migrations'
     ORDER BY 1, 2`,
  ),
  triggers: await sql(
    `SELECT tgrelid::regclass::text AS on_table, pg_get_triggerdef(oid) AS definition
     FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1, 2`,
  ),
});

const undoRelease14 = async () => {
  await sql("DROP TABLE awards, evaluations, fx_rates, quote_lines, quotes");
  await sql("DELETE FROM schema_migrations WHERE name = 'releases/v1.4.sql'");
};

const undoRelease13 = async () => {
  await undoRelease14();
  await sql(`DROP TABLE outbox_actions, reply_attachments, reply_triage, rfq_enquiry_versions,
    approval_decisions, approval_tasks, approval_policies, supplier_eligibility_results CASCADE`);
  await sql("DROP FUNCTION lock_enquiry_version");
  await sql(`ALTER TABLE rfq_supplier_enquiry_replies DROP COLUMN is_late,
    DROP COLUMN superseded_by, DROP COLUMN linked_by`);
  await sql("ALTER TABLE mock_mail_outbox DROP COLUMN idempotency_key");
  await sql(`ALTER TABLE rfq_tasks DROP CONSTRAINT rfq_tasks_task_type_check,
    ADD CONSTRAINT rfq_tasks_task_type_check CHECK (task_type IN ('CLARIFICATION'))`);
};

it("v1.3 upgrades an existing database and keeps what was already sent", async () => {
  const wanted = await describeSchema();
  await runMigrations({ silent: true });
  await undoRelease13();
  await sql("DELETE FROM schema_migrations WHERE name = 'releases/v1.3.sql'");
  await sql("INSERT INTO rfqs (id, internal_id) VALUES (900, 'RFQ-900')");
  await sql("INSERT INTO suppliers (id, name, supplier_type) VALUES (900, 'Sent before', 'LOCAL')");
  await sql(`INSERT INTO rfq_supplier_enquiries (id, rfq_id, supplier_id, status, to_email, sent_at, sent_content)
     VALUES (900, 900, 900, 'SENT', 'old@test.example', '2026-01-05', '{"rows":[["1"]]}')`);

  expect((await runMigrations({ silent: true })).applied).toEqual(["releases/v1.3.sql", "releases/v1.4.sql"]);
  expect(await describeSchema()).toEqual(wanted);
  await sql("DELETE FROM schema_migrations WHERE name = 'releases/v1.3.sql'");
  await runMigrations({ silent: true });
  expect(await describeSchema()).toEqual(wanted);
  expect(await sql("SELECT version, status, to_email, content FROM rfq_enquiry_versions")).toEqual([
    { version: 1, status: "SENT", to_email: "old@test.example", content: { rows: [["1"]] } },
  ]);
  expect(await sql("SELECT COUNT(*)::int AS n FROM approval_policies")).toEqual([{ n: 4 }]);
  await sql("DELETE FROM rfqs WHERE id = 900");
  await sql("DELETE FROM suppliers WHERE id = 900");
});

it("v1.2 upgrades an existing database, keeps its data and encrypts its tokens", async () => {
  const wanted = await describeSchema();
  await runMigrations({ silent: true });
  await sql("DELETE FROM schema_migrations WHERE name IN ('releases/v1.2.sql', 'releases/v1.3.sql')");
  const user = await makeUser();
  await sql(
    "INSERT INTO rfqs (internal_id, customer_rfq_number) VALUES ('RFQ-1', 'KEEP-ME')",
  );
  await sql("INSERT INTO suppliers (name, supplier_type) VALUES ('Old supplier', 'LOCAL')");

  await undoRelease13();
  // Back to v1.1.
  await sql(`DROP TABLE audit_events, ai_calls, rfq_field_evidence, rfq_tasks,
    supplier_certificates, supplier_restrictions, rfq_source_snapshots CASCADE`);
  await sql("DROP FUNCTION reject_row_change");
  await sql(`ALTER TABLE rfq_documents DROP COLUMN version, DROP COLUMN source_snapshot_id,
    DROP COLUMN extraction_error, DROP COLUMN extraction_warnings, DROP COLUMN expected_line_count`);
  await sql("ALTER TABLE suppliers DROP COLUMN approval_status");
  await sql("ALTER TABLE rfq_activity_logs ALTER COLUMN token_cost TYPE NUMERIC(12, 2)");
  await sql(
    `INSERT INTO rfq_intake_mailbox (id, provider, email, access_token, refresh_token, token_expires_at, connected_by)
     VALUES (1, 'MICROSOFT', 'rfq@test.example', 'mock-plain-access', 'mock-plain-refresh', NOW(), $1)`,
    [user.sub],
  );

  expect((await runMigrations({ silent: true })).applied).toEqual([
    "releases/v1.2.sql",
    "releases/v1.3.sql",
    "releases/v1.4.sql",
  ]);
  expect(await describeSchema()).toEqual(wanted);

  // Running the same release again changes nothing.
  await sql("DELETE FROM schema_migrations WHERE name = 'releases/v1.2.sql'");
  await runMigrations({ silent: true });
  expect(await describeSchema()).toEqual(wanted);
  expect((await runMigrations({ silent: true })).applied).toEqual([]);

  expect(await sql("SELECT customer_rfq_number FROM rfqs")).toEqual([
    { customer_rfq_number: "KEEP-ME" },
  ]);
  expect(await sql("SELECT approval_status FROM suppliers")).toEqual([
    { approval_status: "PROVISIONAL" },
  ]);

  expect(await encryptStoredTokens()).toBe(2);
  expect(await encryptStoredTokens()).toBe(0);
  const [stored] = await sql("SELECT access_token, refresh_token FROM rfq_intake_mailbox");
  expect(JSON.stringify(stored)).not.toMatch(/plain/);
  expect(await getIntakeMailbox()).toMatchObject({
    accessToken: "mock-plain-access",
    refreshToken: "mock-plain-refresh",
  });
});

it("the database refuses to change or delete audit events and source snapshots", async () => {
  const user = await makeUser();
  await recordAudit({
    actorId: user.sub,
    action: "rfq.created",
    entityType: "rfq",
    entityId: 1,
    rfqId: 1,
  });
  await sql(
    `INSERT INTO rfq_source_snapshots (rfq_id, relation, source, raw_reference, hash)
     VALUES (1, 'ORIGINAL', 'MANUAL', '1', 'x')`,
  );
  for (const table of ["audit_events", "rfq_source_snapshots"]) {
    await expect(sql(`UPDATE ${table} SET rfq_id = 2`)).rejects.toThrow(/append-only/);
    await expect(sql(`DELETE FROM ${table}`)).rejects.toThrow(/append-only/);
    await expect(sql(`TRUNCATE ${table} CASCADE`)).rejects.toThrow(/append-only/);
  }
  expect(await sql("SELECT actor_email, action FROM audit_events")).toEqual([
    { actor_email: user.email, action: "rfq.created" },
  ]);
});
