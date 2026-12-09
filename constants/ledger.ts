import type { AuditEvent } from "@/types/audit";
import type {
  NavigationItemConfig,
  SupplierProfile,
  TransactionRecordInput,
  TransactionType,
} from "@/types/ledger";
import type { AppSettings } from "@/types/settings";

export const APP_NAME = "Supplier Ledger";

export const SUPPLIER_PROFILE: SupplierProfile = {
  name: "Spider",
  code: "SUP-01",
  category: "Primary Supplier",
  currency: "INR",
  isMockProfile: false,
};

export const NAVIGATION_ITEMS: NavigationItemConfig[] = [
  {
    label: "Dashboard",
    href: "/",
    iconName: "dashboard",
  },
  {
    label: "Transactions",
    href: "/transactions",
    iconName: "transactions",
  },
  {
    label: "History",
    href: "/history",
    iconName: "history",
  },
  {
    label: "Settings",
    href: "/settings",
    iconName: "settings",
  },
];

export const DEFAULT_APP_SETTINGS: AppSettings = {
  general: {
    dateFormat: "DD MMM YYYY",
    timeZone: "Asia/Kolkata",
    currency: "INR",
  },
  supplier: {
    name: SUPPLIER_PROFILE.name,
    code: SUPPLIER_PROFILE.code,
    contactPerson: "",
    contactNumber: "",
    email: "",
    address: "",
  },
  business: {
    businessName: "",
    ownerName: "",
    contactNumber: "",
    email: "",
  },
  appearance: {
    theme: "light",
  },
};

export const RECENT_TRANSACTIONS_LIMIT = 8;

export const TRANSACTION_TYPE_OPTIONS: {
  value: TransactionType;
  label: string;
}[] = [
  { value: "payment", label: "Payment only" },
  { value: "billing", label: "Billing only" },
  { value: "combined", label: "Payment & Billing" },
];

/**
 * Empty initial transaction list for clean local session startup.
 */
export const MOCK_TRANSACTIONS: TransactionRecordInput[] = [];

/**
 * Empty initial audit event list for clean local session startup.
 */
export const MOCK_AUDIT_EVENTS: AuditEvent[] = [];
