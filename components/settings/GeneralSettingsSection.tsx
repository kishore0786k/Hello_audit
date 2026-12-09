"use client";

import { useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Select } from "@/components/ui/Select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDisplayDate } from "@/lib/formatters";
import type { DateFormatOption, GeneralSettings } from "@/types/settings";

interface GeneralSettingsSectionProps {
  general: GeneralSettings;
  onSaveDateFormat: (dateFormat: DateFormatOption) => void;
}

const DATE_FORMAT_OPTIONS: { value: DateFormatOption; label: string }[] = [
  { value: "DD MMM YYYY", label: "DD MMM YYYY — 05 Dec 2026" },
  { value: "DD-MM-YYYY", label: "DD-MM-YYYY — 05-12-2026" },
  { value: "YYYY-MM-DD", label: "YYYY-MM-DD — 2026-12-05" },
];

export function GeneralSettingsSection({
  general,
  onSaveDateFormat,
}: GeneralSettingsSectionProps) {
  const [selectedFormat, setSelectedFormat] = useState<DateFormatOption>(
    general.dateFormat
  );

  const isDirty = selectedFormat !== general.dateFormat;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isDirty) return;
    onSaveDateFormat(selectedFormat);
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>General Preferences</CardTitle>
            <CardDescription>
              Configure display date format and review fixed regional settings.
            </CardDescription>
          </div>
          <StatusBadge tone="settled">Available Now</StatusBadge>
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5">
          <FormField
            id="settings-date-format"
            label="Display date format"
            hint={`Preview: ${formatDisplayDate("2026-12-05", selectedFormat)}`}
          >
            <Select
              id="settings-date-format"
              value={selectedFormat}
              onChange={(e) =>
                setSelectedFormat(e.target.value as DateFormatOption)
              }
            >
              {DATE_FORMAT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </FormField>
          <p className="-mt-3 text-xs text-slate-500 dark:text-slate-400">
            Changes how transaction dates are displayed across Dashboard,
            Transactions, and History without modifying stored ISO dates.
          </p>

          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 dark:border-slate-700/80">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-900/60">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <Lock
                    className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
                    aria-hidden="true"
                  />
                  Time Zone
                </span>
                <StatusBadge tone="neutral">Fixed</StatusBadge>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Asia/Kolkata (IST)
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Audit timestamps are formatted consistently in IST.
              </p>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-900/60">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <Lock
                    className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
                    aria-hidden="true"
                  />
                  Ledger Currency
                </span>
                <StatusBadge tone="neutral">Fixed</StatusBadge>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Indian Rupee (INR ₹)
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Locked to prevent misrepresenting historical ledger amounts.
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-700">
            <Button
              type="button"
              variant="secondary"
              disabled={!isDirty}
              onClick={() => setSelectedFormat(general.dateFormat)}
            >
              Cancel / Reset
            </Button>
            <Button type="submit" disabled={!isDirty}>
              Save Changes
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
