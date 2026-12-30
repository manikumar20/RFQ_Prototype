import { expect, it } from "vitest";
import { createDemoCases } from "../../config/demoCases.js";
import { sql } from "../setup/helpers.js";

it("builds one sample RFQ per stage and adds nothing the second time", async () => {
  await sql(`INSERT INTO auth_users (email, password_hash, name, role) VALUES
    ('superadmin@demo.example', 'x', 'Super', 1), ('admin@demo.example', 'x', 'Admin', 2), ('user@demo.example', 'x', 'User', 3)`);
  await sql(`INSERT INTO suppliers (name, supplier_type, email) VALUES
    ('Gulf Valve Traders (Demo)', 'LOCAL', 'a@a.example'), ('Orbit Flow Controls (Demo)', 'GLOBAL', 'b@b.example'),
    ('Dammam Fasteners (Demo)', 'LOCAL', 'c@c.example'), ('Emirates Automation Parts (Demo)', 'LOCAL', 'd@d.example')`);
  expect(await createDemoCases()).toHaveLength(7);
  expect((await sql("SELECT status FROM rfqs ORDER BY customer_rfq_number")).map((row) => row.status)).toEqual([
    "REVIEW", "SUPPLIER_IDENTIFICATION", "SUPPLIER_ENQUIRY", "WAITING_FOR_QUOTES", "SUPPLIER_SELECTION", "SUPPLIER_SELECTION", "COMPLETED",
  ]);
  expect(await sql("SELECT scope FROM approval_tasks WHERE status = 'PENDING' ORDER BY id")).toEqual([{ scope: "SHORTLIST" }, { scope: "AWARD" }]);
  expect(await createDemoCases()).toEqual([]);
});
