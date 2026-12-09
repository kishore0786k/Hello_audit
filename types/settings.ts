export type DateFormatOption = "DD MMM YYYY" | "DD-MM-YYYY" | "YYYY-MM-DD";

export interface GeneralSettings {
  dateFormat: DateFormatOption;
  timeZone: "Asia/Kolkata";
  currency: "INR";
}

export interface SupplierSettings {
  name: string;
  code: string;
  contactPerson: string;
  contactNumber: string;
  email: string;
  address: string;
}

export interface BusinessSettings {
  businessName: string;
  ownerName: string;
  contactNumber: string;
  email: string;
}

export type ThemeOption = "light" | "dark";

export interface AppearanceSettings {
  theme: ThemeOption;
}

export interface AppSettings {
  general: GeneralSettings;
  supplier: SupplierSettings;
  business: BusinessSettings;
  appearance: AppearanceSettings;
}
