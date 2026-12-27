-- Matching data. Kept in sync with config/migrations/releases/v1.0.sql.

-- Matching data: maker groups, what each supplier sells, customer code memory.
-- Group spellings of one maker ("SIEMENS AG, KARLSRUHE" -> Siemens).
ALTER TABLE manufacturers
  ADD COLUMN IF NOT EXISTS parent_id INTEGER REFERENCES manufacturers (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS manufacturers_parent_id ON manufacturers (parent_id);

-- Makers a supplier sells; spares_authorized marks OEM spares channels.
CREATE TABLE IF NOT EXISTS supplier_manufacturers (
  supplier_id INTEGER NOT NULL REFERENCES suppliers (id) ON DELETE CASCADE,
  manufacturer_id INTEGER NOT NULL REFERENCES manufacturers (id) ON DELETE CASCADE,
  spares_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (supplier_id, manufacturer_id)
);

CREATE INDEX IF NOT EXISTS supplier_manufacturers_manufacturer
  ON supplier_manufacturers (manufacturer_id);

INSERT INTO supplier_manufacturers (supplier_id, manufacturer_id)
SELECT id, manufacturer_id FROM suppliers WHERE manufacturer_id IS NOT NULL
ON CONFLICT (supplier_id, manufacturer_id) DO NOTHING;

-- Product categories a supplier covers (VALVE, INSTRUMENT, CABLE ...).
CREATE TABLE IF NOT EXISTS supplier_categories (
  supplier_id INTEGER NOT NULL REFERENCES suppliers (id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS supplier_categories_uidx
  ON supplier_categories (supplier_id, UPPER(category));

-- Customer material code -> product confirmed for it last time.
CREATE TABLE IF NOT EXISTS customer_material_codes (
  customer_key TEXT NOT NULL,
  material_code TEXT NOT NULL,
  product_id INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  manufacturer_id INTEGER REFERENCES manufacturers (id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (customer_key, material_code)
);

-- Copy of the columns and rows actually emailed to the supplier.
ALTER TABLE rfq_supplier_enquiries
  ADD COLUMN IF NOT EXISTS sent_content JSONB;
