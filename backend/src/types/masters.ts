export type MasterStatus = "ACTIVE" | "INACTIVE";

export const MASTER_STATUSES = {
  ACTIVE: "ACTIVE",
  INACTIVE: "INACTIVE",
} as const satisfies Record<string, MasterStatus>;

export type SupplierType = "LOCAL" | "GLOBAL";

export const SUPPLIER_TYPES = {
  LOCAL: "LOCAL",
  GLOBAL: "GLOBAL",
} as const satisfies Record<string, SupplierType>;

export type Manufacturer = {
  id: number;
  name: string;
  country: string;
  canSellDirectly: boolean;
  notes: string;
  status: MasterStatus;
  /** Main maker this one is grouped under (another spelling or a subsidiary). */
  parentId: number | null;
  parentName: string | null;
};

export type ManufacturerInput = {
  name: string;
  country: string;
  canSellDirectly: boolean;
  notes: string;
  status: MasterStatus;
  /** Omit to keep the current group; null removes it. */
  parentId?: number | null;
};

export type ProductManufacturerLink = {
  manufacturerId: number;
  manufacturerName: string;
  partNumber: string;
};

export type ProductSupplierLink = {
  supplierId: number;
  supplierName: string;
};

export type ProductManufacturerInput = {
  manufacturerId: number;
  partNumber: string;
};

export type Product = {
  id: number;
  partDescription: string;
  category: string;
  model: string;
  technicalSpecification: string;
  status: MasterStatus;
  manufacturerName: string;
  partNumber: string;
  manufacturerCount: number;
  supplierCount: number;
  manufacturers: ProductManufacturerLink[];
  suppliers: ProductSupplierLink[];
};

export type ProductInput = {
  partDescription: string;
  category: string;
  model: string;
  technicalSpecification: string;
  status: MasterStatus;
  manufacturers: ProductManufacturerInput[];
  supplierIds: number[];
};

export type Supplier = {
  id: number;
  name: string;
  supplierType: SupplierType;
  country: string;
  region: string;
  isManufacturer: boolean;
  manufacturerId: number | null;
  manufacturerName: string | null;
  website: string;
  email: string;
  status: MasterStatus;
};

export type SupplierInput = {
  name: string;
  supplierType: SupplierType;
  country: string;
  region: string;
  isManufacturer: boolean;
  manufacturerId: number | null;
  website: string;
  email: string;
  status: MasterStatus;
};

/** What a supplier sells: used by supplier matching (makers, spares, categories). */
export type SupplierCapabilities = {
  manufacturers: {
    manufacturerId: number;
    manufacturerName: string;
    sparesAuthorized: boolean;
  }[];
  categories: string[];
};

export type SupplierCapabilitiesInput = {
  manufacturers: { manufacturerId: number; sparesAuthorized: boolean }[];
  categories: string[];
};
