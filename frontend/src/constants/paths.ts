export const PATHS = {
  HOME: "/",
  LOGIN: "/login",
  DASHBOARD: "/dashboard",
  RFQ_UNASSIGNED: "/rfqs/unassigned",
  RFQ_MINE: "/rfqs/mine",
  RFQ_HISTORY: "/rfqs/history",
  RFQ_NEW: "/rfqs/new",
  RFQ_DETAIL: "/rfqs/:rfqId",
  SUPPLIERS: "/masters/suppliers",
  SUPPLIER_NEW: "/masters/suppliers/new",
  SUPPLIER_DETAIL: "/masters/suppliers/:supplierId",
  MANUFACTURERS: "/masters/manufacturers",
  MANUFACTURER_NEW: "/masters/manufacturers/new",
  MANUFACTURER_DETAIL: "/masters/manufacturers/:manufacturerId",
  PRODUCTS: "/masters/products",
  PRODUCT_NEW: "/masters/products/new",
  PRODUCT_DETAIL: "/masters/products/:productId",
  TEMPLATES: "/templates",
  TEMPLATE_NEW: "/templates/new",
  TEMPLATE_DETAIL: "/templates/:templateId",
  APPROVALS: "/approvals",
  REPLIES: "/replies",
  EXCHANGE_RATES: "/exchange-rates",
  USERS: "/masters/users",
  USER_NEW: "/masters/users/new",
  USER_DETAIL: "/masters/users/:userId",
  PROFILE: "/profile",
} as const;

/** Start of every detail page path in a section, e.g. "/rfqs/12". */
export const PATH_PREFIXES = {
  RFQ: "/rfqs/",
  SUPPLIER: `${PATHS.SUPPLIERS}/`,
  MANUFACTURER: `${PATHS.MANUFACTURERS}/`,
  PRODUCT: `${PATHS.PRODUCTS}/`,
  TEMPLATE: `${PATHS.TEMPLATES}/`,
  USER: `${PATHS.USERS}/`,
} as const;

export const rfqDetailPath = (rfqId: number | string) =>
  `${PATH_PREFIXES.RFQ}${rfqId}`;

export const supplierDetailPath = (supplierId: number | string) =>
  `${PATH_PREFIXES.SUPPLIER}${supplierId}`;

export const manufacturerDetailPath = (manufacturerId: number | string) =>
  `${PATH_PREFIXES.MANUFACTURER}${manufacturerId}`;

export const productDetailPath = (productId: number | string) =>
  `${PATH_PREFIXES.PRODUCT}${productId}`;

export const templateDetailPath = (templateId: number | string) =>
  `${PATH_PREFIXES.TEMPLATE}${templateId}`;

export const userDetailPath = (userId: number | string) =>
  `${PATH_PREFIXES.USER}${userId}`;
