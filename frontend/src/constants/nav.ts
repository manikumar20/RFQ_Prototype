import {
  BadgeCheck,
  Building2,
  Coins,
  Factory,
  History,
  Inbox,
  LayoutDashboard,
  LayoutTemplate,
  ListTodo,
  MailQuestion,
  Package,
  Users,
} from "lucide-react";
import { PATH_PREFIXES, PATHS } from "@/constants/paths";
import { RFQ_QUEUE_VIEWS } from "@/constants/rfq";
import {
  ADMIN_ROLES,
  ALL_ROLES,
  USER_ONLY_ROLES,
  isAdminRole,
  SUPER_ADMIN_ROLES,
  type UserRole,
} from "@/constants/roles";

export const APP_NAV = [
  {
    id: "dashboard",
    label: "Dashboard",
    to: PATHS.DASHBOARD,
    icon: LayoutDashboard,
    roles: ALL_ROLES,
  },
  {
    id: RFQ_QUEUE_VIEWS.UNASSIGNED,
    label: "Incoming RFQs",
    to: PATHS.RFQ_UNASSIGNED,
    icon: Inbox,
    roles: ADMIN_ROLES,
  },
  {
    id: RFQ_QUEUE_VIEWS.MINE,
    label: "My Queue",
    to: PATHS.RFQ_MINE,
    icon: ListTodo,
    roles: USER_ONLY_ROLES,
  },
  {
    id: RFQ_QUEUE_VIEWS.HISTORY,
    label: "RFQ History",
    to: PATHS.RFQ_HISTORY,
    icon: History,
    roles: ADMIN_ROLES,
  },
  {
    id: "approvals",
    label: "Approvals",
    to: PATHS.APPROVALS,
    icon: BadgeCheck,
    roles: ALL_ROLES,
  },
  {
    id: "replies",
    label: "Unplaced replies",
    to: PATHS.REPLIES,
    icon: MailQuestion,
    roles: ALL_ROLES,
  },
  {
    id: "suppliers",
    label: "Suppliers",
    to: PATHS.SUPPLIERS,
    icon: Building2,
    roles: ADMIN_ROLES,
  },
  {
    id: "manufacturers",
    label: "Manufacturers",
    to: PATHS.MANUFACTURERS,
    icon: Factory,
    roles: ADMIN_ROLES,
  },
  {
    id: "products",
    label: "Products",
    to: PATHS.PRODUCTS,
    icon: Package,
    roles: ADMIN_ROLES,
  },
  {
    id: "exchange-rates",
    label: "Exchange rates",
    to: PATHS.EXCHANGE_RATES,
    icon: Coins,
    roles: ADMIN_ROLES,
  },
  {
    id: "templates",
    label: "RFQ Templates",
    to: PATHS.TEMPLATES,
    icon: LayoutTemplate,
    roles: ADMIN_ROLES,
  },
  {
    id: "users",
    label: "Users",
    to: PATHS.USERS,
    icon: Users,
    roles: SUPER_ADMIN_ROLES,
  },
];

export const navForRole = (role: UserRole) =>
  APP_NAV.filter((item) => item.roles.includes(role));

export const homePathForRole = (role: UserRole) =>
  isAdminRole(role) ? PATHS.RFQ_UNASSIGNED : PATHS.RFQ_MINE;

export const backPathForPath = (
  pathname: string,
  from = "",
  role?: UserRole,
) => {
  if (pathname === PATHS.RFQ_NEW) return PATHS.RFQ_UNASSIGNED;
  if (
    pathname.startsWith(PATH_PREFIXES.RFQ) &&
    pathname !== PATHS.RFQ_UNASSIGNED &&
    pathname !== PATHS.RFQ_MINE &&
    pathname !== PATHS.RFQ_HISTORY
  ) {
    if (from === RFQ_QUEUE_VIEWS.MINE) return PATHS.RFQ_MINE;
    if (from === RFQ_QUEUE_VIEWS.HISTORY) return PATHS.RFQ_HISTORY;
    if (from === RFQ_QUEUE_VIEWS.UNASSIGNED) return PATHS.RFQ_UNASSIGNED;
    return role ? homePathForRole(role) : PATHS.RFQ_MINE;
  }
  if (pathname.startsWith(PATH_PREFIXES.SUPPLIER)) return PATHS.SUPPLIERS;
  if (pathname.startsWith(PATH_PREFIXES.MANUFACTURER)) {
    return PATHS.MANUFACTURERS;
  }
  if (pathname.startsWith(PATH_PREFIXES.PRODUCT)) return PATHS.PRODUCTS;
  if (pathname.startsWith(PATH_PREFIXES.TEMPLATE)) return PATHS.TEMPLATES;
  if (pathname.startsWith(PATH_PREFIXES.USER)) return PATHS.USERS;
  if (pathname === PATHS.PROFILE)
    return role ? homePathForRole(role) : PATHS.RFQ_MINE;
  return null;
};

export const titleForPath = (pathname: string) => {
  const exact = APP_NAV.find((item) => item.to === pathname);
  if (exact) return exact.label;

  if (pathname === PATHS.RFQ_NEW) return "Create RFQ";
  if (pathname === PATHS.SUPPLIER_NEW) return "Add Supplier";
  if (pathname === PATHS.MANUFACTURER_NEW) return "Add Manufacturer";
  if (pathname === PATHS.PRODUCT_NEW) return "Add Product";
  if (pathname === PATHS.TEMPLATE_NEW) return "New RFQ Template";
  if (pathname === PATHS.USER_NEW) return "Create User";
  if (pathname === PATHS.PROFILE) return "Profile";
  if (pathname.startsWith(PATH_PREFIXES.RFQ)) return "RFQ Detail";
  if (pathname.startsWith(PATH_PREFIXES.SUPPLIER)) return "Supplier";
  if (pathname.startsWith(PATH_PREFIXES.MANUFACTURER)) return "Manufacturer";
  if (pathname.startsWith(PATH_PREFIXES.PRODUCT)) return "Product";
  if (pathname.startsWith(PATH_PREFIXES.TEMPLATE)) return "RFQ Template";
  if (pathname.startsWith(PATH_PREFIXES.USER)) return "Edit User";
  return "RFQ Automation";
};
