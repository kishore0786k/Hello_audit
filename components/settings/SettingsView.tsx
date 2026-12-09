"use client";

import { useState } from "react";
import {
  Building2,
  CheckCircle2,
  Database,
  FileDown,
  Info,
  Palette,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { useLedger } from "@/components/providers/LedgerProvider";
import { AboutSettingsSection } from "@/components/settings/AboutSettingsSection";
import { AppearanceSettingsSection } from "@/components/settings/AppearanceSettingsSection";
import { DataBackupsSection } from "@/components/settings/DataBackupsSection";
import { ExportSettingsSection } from "@/components/settings/ExportSettingsSection";
import { GeneralSettingsSection } from "@/components/settings/GeneralSettingsSection";
import { SupplierBusinessSection } from "@/components/settings/SupplierBusinessSection";
import { Select } from "@/components/ui/Select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { APP_NAME } from "@/constants/ledger";
import type {
  BusinessSettings,
  DateFormatOption,
  SupplierSettings,
  ThemeOption,
} from "@/types/settings";

type SettingsSectionId =
  | "general"
  | "supplier_business"
  | "appearance"
  | "data_backups"
  | "export"
  | "about";

interface SettingsViewProps {
  appVersion: string;
}

const SETTINGS_SECTIONS: {
  id: SettingsSectionId;
  label: string;
  icon: typeof SlidersHorizontal;
  planned?: boolean;
}[] = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "supplier_business", label: "Supplier & Business", icon: Building2 },
  { id: "appearance", label: "Appearance", icon: Palette },
  {
    id: "data_backups",
    label: "Data & Backups",
    icon: Database,
  },
  { id: "export", label: "Export", icon: FileDown },
  { id: "about", label: "About", icon: Info },
];

export function SettingsView({ appVersion }: SettingsViewProps) {
  const {
    settings,
    recalculationPending,
    updateDateFormat,
    updateTheme,
    updateSupplierAndBusiness,
  } = useLedger();

  const [activeSection, setActiveSection] =
    useState<SettingsSectionId>("general");
  const [feedback, setFeedback] = useState<string | null>(null);

  function handleSaveDateFormat(dateFormat: DateFormatOption) {
    updateDateFormat(dateFormat);
    setFeedback(`Display date format updated to ${dateFormat} (in-memory).`);
  }

  function handleSelectTheme(theme: ThemeOption) {
    if (theme === settings.appearance.theme) return;
    updateTheme(theme);
    setFeedback(
      `Appearance updated to ${theme === "dark" ? "Dark" : "Light"} Theme (in-memory).`
    );
  }

  function handleSaveSupplierAndBusiness(
    supplier: SupplierSettings,
    business: BusinessSettings
  ) {
    updateSupplierAndBusiness(supplier, business);
    setFeedback(
      "Supplier and business details updated across the application shell (in-memory)."
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${APP_NAME} / Settings`}
        title="Settings"
        subtitle="Manage supplier information, business details, application preferences and data-management options."
        badge={
          recalculationPending ? (
            <StatusBadge tone="pending">Balance Pending</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">Local Session</StatusBadge>
          )
        }
      />

      {feedback ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
              aria-hidden="true"
            />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Mobile section selector */}
        <div className="lg:hidden">
          <label
            htmlFor="settings-section-select"
            className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            Settings section
          </label>
          <Select
            id="settings-section-select"
            value={activeSection}
            onChange={(e) => {
              setFeedback(null);
              setActiveSection(e.target.value as SettingsSectionId);
            }}
          >
            {SETTINGS_SECTIONS.map((section) => (
              <option key={section.id} value={section.id}>
                {section.label}
                {section.planned ? " (Future Phase)" : ""}
              </option>
            ))}
          </Select>
        </div>

        {/* Desktop section navigation */}
        <nav
          aria-label="Settings sections"
          className="hidden rounded-lg border border-token bg-surface p-2 lg:col-span-3 lg:block"
        >
          <ul className="space-y-1">
            {SETTINGS_SECTIONS.map((section) => {
              const Icon = section.icon;
              const isActive = activeSection === section.id;

              return (
                <li key={section.id}>
                  <button
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => {
                      setFeedback(null);
                      setActiveSection(section.id);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-[#101D38] text-white dark:bg-[#3157B7] dark:text-white"
                        : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive
                            ? "text-[#D5A343] dark:text-white"
                            : "text-ink-subtle"
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{section.label}</span>
                    </span>
                    {section.planned ? (
                      <StatusBadge
                        tone={isActive ? "neutral" : "planned"}
                        className={
                          isActive
                            ? "border-[#D5A343]/40 bg-[#D5A343]/15 text-[#F5D68E] dark:border-white/30 dark:bg-white/15 dark:text-white"
                            : "text-[11px]"
                        }
                      >
                        Planned
                      </StatusBadge>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Active settings section panel */}
        <div className="lg:col-span-9">
          {activeSection === "general" ? (
            <GeneralSettingsSection
              key={settings.general.dateFormat}
              general={settings.general}
              onSaveDateFormat={handleSaveDateFormat}
            />
          ) : null}

          {activeSection === "supplier_business" ? (
            <SupplierBusinessSection
              key={`${settings.supplier.name}-${settings.supplier.code}-${settings.business.businessName}`}
              supplier={settings.supplier}
              business={settings.business}
              onSave={handleSaveSupplierAndBusiness}
            />
          ) : null}

          {activeSection === "appearance" ? (
            <AppearanceSettingsSection
              theme={settings.appearance.theme}
              onSelectTheme={handleSelectTheme}
            />
          ) : null}

          {activeSection === "data_backups" ? <DataBackupsSection /> : null}

          {activeSection === "export" ? <ExportSettingsSection /> : null}

          {activeSection === "about" ? (
            <AboutSettingsSection appVersion={appVersion} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
