import { afterAll, beforeAll, expect, it } from "vitest";
import type { AuthUser } from "../../src/types/auth.js";
import { parseCsv } from "../../src/utils/csv/parseCsv.js";
import { makeUser, sql, startApi } from "../setup/helpers.js";

const api = startApi();
let admin: AuthUser;
let supplierId: number;
const form = { name: "Acme Valves", supplierType: "LOCAL" };

beforeAll(async () => {
  admin = await makeUser();
  const { status, body } = await api.call(admin, "POST", "/suppliers", form);
  expect(status).toBe(201);
  expect(body.approvalStatus).toBe("PROVISIONAL");
  supplierId = body.id;
});
afterAll(() => api.close());

it("a client that does not send the approval status cannot unblock a supplier", async () => {
  const path = `/suppliers/${supplierId}`;
  await api.call(admin, "PATCH", path, { ...form, approvalStatus: "BLOCKED" });
  const { body } = await api.call(admin, "PATCH", path, { ...form, country: "UAE" });
  expect(body).toMatchObject({ approvalStatus: "BLOCKED", country: "UAE" });
  expect((await api.call(admin, "PATCH", path, { ...form, approvalStatus: "MAYBE" })).status).toBe(400);
});

it("only admins see or change compliance data", async () => {
  const buyer = await makeUser(3);
  for (const [method, path] of [
    ["GET", `/suppliers/${supplierId}/certificates`],
    ["GET", `/suppliers/${supplierId}/restrictions`],
    ["POST", "/suppliers/certificates/import"],
  ] as const) {
    expect((await api.call(buyer, method, path)).status).toBe(403);
  }
});

it("certificates can be added, changed, given a document and deleted", async () => {
  const path = `/suppliers/${supplierId}/certificates`;
  const input = { type: "ISO 9001", number: "Q-1", issuer: "TUV", validFrom: "2026-01-01", expiryDate: "2028-12-31" };
  const created = await api.call(admin, "POST", path, input);
  expect(created).toMatchObject({ status: 201, body: input });
  expect((await api.call(admin, "POST", path, { ...input, number: "q-1" })).status).toBe(409);
  expect((await api.call(admin, "POST", path, { ...input, number: "Q-2", expiryDate: "2025-01-01" })).status).toBe(400);
  expect((await api.call(admin, "POST", path, { ...input, number: "Q-2", expiryDate: "2027-02-30" })).status).toBe(400);

  const one = `${path}/${created.body.id}`;
  // An unknown expiry date stays unknown.
  const changed = await api.call(admin, "PATCH", one, { ...input, expiryDate: "" });
  expect(changed.body.expiryDate).toBeNull();

  const file = new FormData();
  file.append("file", new Blob(["%PDF-1.4 certificate"]), "iso.pdf");
  expect((await api.call(admin, "POST", `${one}/document`, file)).body.documentName).toBe("iso.pdf");
  expect((await api.call(admin, "GET", `${one}/document`)).body).toMatch(/certificate/);

  expect((await api.call(admin, "DELETE", one)).status).toBe(204);
  expect((await api.call(admin, "GET", path)).body).toEqual([]);
});

it("restrictions are a list of what the supplier cannot supply", async () => {
  const path = `/suppliers/${supplierId}/restrictions`;
  const restrictions = [
    { type: "CATEGORY", value: "PUMPS", reason: "Not certified" },
    { type: "REGION", value: "Qatar", reason: "" },
  ];
  expect((await api.call(admin, "PUT", path, { restrictions })).body).toMatchObject(restrictions);
  expect(
    (await api.call(admin, "PUT", path, { restrictions: [restrictions[1], { ...restrictions[1], value: "QATAR" }] })).status,
  ).toBe(400);
  expect((await api.call(admin, "GET", path)).body).toHaveLength(2);
});

it("CSV import saves the good rows and reports the others by line", async () => {
  const csv = [
    "supplier_name,certificate_type,certificate_number,issuer,valid_from,expiry_date",
    'acme valves,ISO 9001,A-1,"TUV, Dubai",2026-01-01,2028-12-31',
    "Acme Valves,API 6D,,,,",
    "Nobody Ltd,ISO 9001,N-1,,,",
    "Acme Valves,ISO 14001,E-1,,,31/12/2027",
    "Acme Valves,,X,,,",
  ].join("\r\n");
  const first = await api.call(admin, "POST", "/suppliers/certificates/import", { csv });
  expect(first.body).toMatchObject({ created: 2, updated: 0 });
  expect(first.body.errors.map((row: { line: number }) => row.line)).toEqual([4, 5, 6]);

  // Importing again updates; an empty cell keeps the stored value.
  const again = await api.call(admin, "POST", "/suppliers/certificates/import", {
    csv: "supplier_name,certificate_type,certificate_number,issuer\nAcme Valves,ISO 9001,A-1,DNV",
  });
  expect(again.body).toEqual({ created: 0, updated: 1, errors: [] });
  const { body } = await api.call(admin, "GET", `/suppliers/${supplierId}/certificates`);
  expect(body).toHaveLength(2);
  expect(body.find((row: { number: string }) => row.number === "A-1")).toMatchObject({
    issuer: "DNV",
    expiryDate: "2028-12-31",
  });
  expect(body.find((row: { number: string }) => row.number === "")).toMatchObject({ expiryDate: null });

  expect((await api.call(admin, "POST", "/suppliers/certificates/import", { csv: "a,b\n1,2" })).status).toBe(400);
});

it("supplier changes are on the audit trail", async () => {
  const actions = new Set(
    (await sql<{ action: string }>("SELECT action FROM audit_events")).map((row) => row.action),
  );
  for (const action of [
    "supplier.created", "supplier.updated", "supplier.restrictions_updated",
    "certificate.saved", "certificate.deleted", "certificate.imported",
  ]) {
    expect(actions).toContain(action);
  }
});

it("reads quoted CSV cells", () => {
  expect(parseCsv('\uFEFFa,b\n"x ""1"", y","two\nlines"\n\nlast,')).toEqual([
    { line: 1, cells: ["a", "b"] },
    { line: 2, cells: ['x "1", y', "two\nlines"] },
    { line: 5, cells: ["last", ""] },
  ]);
  expect(() => parseCsv('a\n"open')).toThrow(/never closed/);
});
