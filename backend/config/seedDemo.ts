import bcrypt from "bcryptjs";
import { closeDatabase, getPool } from "../src/db/_shared/client.js";
import { insertManufacturer } from "../src/db/manufacturers/manufacturerDb.js";
import { insertProduct } from "../src/db/products/productDb.js";
import {
  insertSupplier,
  replaceSupplierCapabilities,
} from "../src/db/suppliers/supplierDb.js";
import { AUTH_LIMITS } from "../src/services/auth/authConstants.js";

/**
 * Made-up demo data. Safe to re-run: existing rows are kept. The catalogue
 * matches the documents in samples/rfq/test-set so matching finds products.
 */

const DEMO_PASSWORD = "demo";

const USERS = [
  ["superadmin@demo.example", "Super Admin Demo", 1],
  ["admin@demo.example", "Admin Demo", 2],
  ["user@demo.example", "User Demo", 3],
] as const;

type SeedSupplier = {
  name: string;
  email: string;
  type: "LOCAL" | "GLOBAL";
  country: string;
  categories: string[];
  makers: string[];
};

const SUPPLIERS: SeedSupplier[] = [
  { name: "Gulf Valve Traders (Demo)", email: "sales@gulfvalve.example", type: "LOCAL", country: "United Arab Emirates", categories: ["VALVE"], makers: ["Cameron", "Velan", "Bonney Forge", "Crane"] },
  { name: "Orbit Flow Controls (Demo)", email: "quotes@orbitflow.example", type: "GLOBAL", country: "United Kingdom", categories: ["VALVE", "ACTUATOR"], makers: ["Cameron", "Keystone", "Swagelok", "Rotork"] },
  { name: "Riverside Pump Supply (Demo)", email: "rfq@riversidepump.example", type: "GLOBAL", country: "United Kingdom", categories: ["PUMP"], makers: ["Grundfos", "NETZSCH", "Wilden"] },
  { name: "Kanto Bearing House (Demo)", email: "export@kantobearing.example", type: "GLOBAL", country: "Japan", categories: ["BEARING"], makers: ["NSK", "SKF", "THK"] },
  { name: "Dammam Fasteners (Demo)", email: "sales@dammamfasteners.example", type: "LOCAL", country: "Saudi Arabia", categories: ["FASTENER", "GASKET"], makers: ["Nord-Lock", "Bumax", "Wurth", "Flexitallic"] },
  { name: "Emirates Automation Parts (Demo)", email: "orders@emautomation.example", type: "LOCAL", country: "United Arab Emirates", categories: ["ELECTRICAL"], makers: ["Siemens AG", "ABB", "Schneider Electric"] },
];

/** description, category, model, maker/part pairs */
const PRODUCTS: [string, string, string, [string, string][]][] = [
  ["Ball Valve Full Bore 2in 600#", "VALVE", "T31", [["Cameron", "T31-2-600-RF"]]],
  ["Gate Valve 4in 300# Flanged", "VALVE", "F10", [["Velan", "F10-3054C-02TY"]]],
  ["Globe Valve 1in 800# SW", "VALVE", "HL-11", [["Bonney Forge", "HL-11-BF-800"]]],
  ["Check Valve Swing 6in 150#", "VALVE", "147XU", [["Crane", "147XU-6"]]],
  ["Butterfly Valve Wafer 8in", "VALVE", "F990", [["Keystone", "F990-08-GEAR"]]],
  ["Needle Valve 1/2in NPT 6000 psi", "VALVE", "1RS8", [["Swagelok", "SS-1RS8"]]],
  ["Centrifugal Pump End Suction", "PUMP", "NB 65-200", [["Grundfos", "NB 65-200/219"]]],
  ["Mechanical Seal for NB 65-200", "PUMP", "BAQE", [["Grundfos", "96416014"]]],
  ["Progressive Cavity Pump", "PUMP", "NM045", [["NETZSCH", "NM045BY01L06B"]]],
  ["Air Operated Double Diaphragm Pump 1in", "PUMP", "PS4", [["Wilden", "PS4-AL-SS-TF"]]],
  ["Deep Groove Ball Bearing 6205ZZ", "BEARING", "6205ZZ", [["NSK", "6205ZZCM"]]],
  ["Spherical Roller Bearing 22220 E", "BEARING", "22220", [["SKF", "22220 EK/C3"]]],
  ["LM Guide Block HSR25", "BEARING", "HSR25", [["THK", "HSR25A1SS"]]],
  ["Stud Bolt with 2 Heavy Hex Nuts 5/8in x 4-1/2in", "FASTENER", "B7", [["Nord-Lock", "SB-B7-0625-450"], ["Bumax", "BX-B7-625"]]],
  ["Hex Bolt M16 x 60 Grade 8.8", "FASTENER", "ISO 4017", [["Wurth", "0057 16 60"]]],
  ["Spiral Wound Gasket 2in 300#", "GASKET", "CGI", [["Flexitallic", "CGI-2-300-SS316-GRPH"]]],
  ["Industrial PLC Controller", "ELECTRICAL", "S7-1200", [["Siemens AG", "6ES7214-1AG40-0XB0"]]],
  ["Motor Soft Starter", "ELECTRICAL", "PSE200U", [["ABB", "PSE210-600-70"]]],
  ["Power Distribution Switch", "ELECTRICAL", "ATS48D22Q", [["Schneider Electric", "ATS48D22Q"]]],
  ["Temperature Controller", "ELECTRICAL", "TC-100", [["General Electric", "DEMO-TC-100"]]],
  ["AC Drive", "ELECTRICAL", "AD-200", [["Mitsubishi", "DEMO-AD-200"]]],
];

const idsByName = async (table: "manufacturers" | "suppliers") => {
  const { rows } = await getPool().query<{ id: number; name: string }>(
    `SELECT id, name FROM ${table}`,
  );
  return new Map(rows.map((row) => [row.name.toLowerCase(), row.id]));
};

const seedUsers = async () => {
  const hash = await bcrypt.hash(DEMO_PASSWORD, AUTH_LIMITS.BCRYPT_ROUNDS);
  for (const [email, name, role] of USERS) {
    await getPool().query(
      `INSERT INTO auth_users (email, password_hash, name, role)
       VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING`,
      [email, hash, name, role],
    );
  }
};

const seedManufacturers = async () => {
  const known = await idsByName("manufacturers");
  const names = new Set([
    ...SUPPLIERS.flatMap((supplier) => supplier.makers),
    ...PRODUCTS.flatMap(([, , , makers]) => makers.map(([maker]) => maker)),
  ]);
  for (const name of names) {
    if (known.has(name.toLowerCase())) continue;
    await insertManufacturer({
      name,
      country: "",
      canSellDirectly: false,
      notes: "",
      status: "ACTIVE",
      parentId: null,
    });
  }
  return idsByName("manufacturers");
};

const seedSuppliers = async (makers: Map<string, number>) => {
  const known = await idsByName("suppliers");
  for (const supplier of SUPPLIERS) {
    if (known.has(supplier.name.toLowerCase())) continue;
    const created = await insertSupplier({
      name: supplier.name,
      supplierType: supplier.type,
      country: supplier.country,
      region: "",
      isManufacturer: false,
      manufacturerId: null,
      website: "",
      email: supplier.email,
      status: "ACTIVE",
    });
    await replaceSupplierCapabilities(created.id, {
      manufacturers: supplier.makers.map((maker) => ({
        manufacturerId: makers.get(maker.toLowerCase()) ?? 0,
        sparesAuthorized: false,
      })),
      categories: supplier.categories,
    });
  }
};

const seedProducts = async (makers: Map<string, number>) => {
  const suppliers = await idsByName("suppliers");
  for (const [partDescription, category, model, pairs] of PRODUCTS) {
    const manufacturers = pairs.map(([maker, partNumber]) => ({
      manufacturerId: makers.get(maker.toLowerCase()) ?? 0,
      partNumber,
    }));
    const { rows } = await getPool().query<{ id: number; links: number }>(
      `SELECT p.id, (SELECT COUNT(*)::int FROM product_manufacturers l WHERE l.product_id = p.id) AS links
       FROM products p WHERE LOWER(p.part_description) = LOWER($1) LIMIT 1`,
      [partDescription],
    );
    const existing = rows[0];
    if (existing) {
      // Rows from the first prototype had no maker, which the app requires.
      if (existing.links === 0) {
        for (const link of manufacturers) {
          await getPool().query(
            `INSERT INTO product_manufacturers (product_id, manufacturer_id, part_number)
             VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
            [existing.id, link.manufacturerId, link.partNumber],
          );
        }
      }
      continue;
    }
    await insertProduct({
      partDescription,
      category,
      model,
      technicalSpecification: "",
      status: "ACTIVE",
      manufacturers,
      supplierIds: SUPPLIERS.filter((supplier) =>
        supplier.makers.includes(pairs[0]?.[0] ?? ""),
      ).flatMap((supplier) => suppliers.get(supplier.name.toLowerCase()) ?? []),
    });
  }
};

/** Corrects rows the first prototype seeded with invalid types or real companies. */
const repairFirstSeed = async () => {
  const pool = getPool();
  await pool.query(
    `UPDATE suppliers SET supplier_type = 'GLOBAL' WHERE supplier_type = 'INTERNATIONAL'`,
  );
  for (const [id, email, name] of [
    [1, "sales@siemens.ae", "Demo Controls UAE"],
    [2, "info@abb.ae", "Demo Power Gulf"],
    [3, "sales@schneider-sa.com", "Demo Electric Middle East"],
    [4, "export@eurotech.de", "Demo Tech Import"],
    [5, "trading@asiatech.sg", "Demo Pacific Supplies"],
  ] as const) {
    await pool.query(
      `UPDATE suppliers SET name = $2, email = $3, website = '' WHERE email = $1`,
      [email, name, `supplier${id}@demo.example`],
    );
  }
  await pool.query(
    `UPDATE rfqs SET customer_name = 'Desert Energy (Demo)', company_name = 'Desert Energy Onshore (Demo)',
       buyer_email = 'buyer@desertenergy.example', internal_id = 'RFQ-' || nextval('rfq_internal_id')
     WHERE buyer_email = 'procurement@adnoc.ae' AND doc_number = 'PO-2024-5000'`,
  );
};

const run = async () => {
  await repairFirstSeed();
  await seedUsers();
  const makers = await seedManufacturers();
  await seedSuppliers(makers);
  await seedProducts(makers);
  console.log("Demo data ready. Sign in with superadmin@, admin@ or user@demo.example / demo");
  await closeDatabase();
};

run().catch((error) => {
  console.error("Demo data failed:", error);
  process.exit(1);
});
