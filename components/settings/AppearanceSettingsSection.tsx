"use client";

import { Moon, Sun } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { ThemeOption } from "@/types/settings";

interface AppearanceSettingsSectionProps {
  theme: ThemeOption;
  onSelectTheme: (theme: ThemeOption) => void;
}

export function AppearanceSettingsSection({
  theme,
  onSelectTheme,
}: AppearanceSettingsSectionProps) {
  const isLight = theme === "light";
  const isDark = theme === "dark";

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>
              Switch between Light and Dark themes across all pages in this
              session.
            </CardDescription>
          </div>
          <StatusBadge tone="settled">
            {isDark ? "Dark Theme Active" : "Light Theme Active"}
          </StatusBadge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div
          role="radiogroup"
          aria-label="Application theme"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <button
            type="button"
            role="radio"
            aria-checked={isLight}
            onClick={() => onSelectTheme("light")}
            className={`cursor-pointer rounded-lg border p-4 text-left transition-colors ${
              isLight
                ? "border-[#101D38] bg-surface-subtle ring-1 ring-[#101D38] dark:border-[#3157B7] dark:bg-[#3157B7]/15 dark:ring-[#3157B7]"
                : "border-token bg-surface hover:border-[#3157B7]/50 dark:hover:border-[#3157B7]/60"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                <Sun
                  className="h-4 w-4 text-[#D5A343]"
                  aria-hidden="true"
                />
                Light Theme
              </span>
              {isLight ? <StatusBadge tone="settled">Active</StatusBadge> : null}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              Warm ivory and cool mist surfaces optimized for daytime scanning
              of financial tables, monetary figures, and audit diffs.
            </p>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={isDark}
            onClick={() => onSelectTheme("dark")}
            className={`cursor-pointer rounded-lg border p-4 text-left transition-colors ${
              isDark
                ? "border-[#101D38] bg-surface-subtle ring-1 ring-[#101D38] dark:border-[#3157B7] dark:bg-[#3157B7]/15 dark:ring-[#3157B7]"
                : "border-token bg-surface hover:border-[#3157B7]/50 dark:hover:border-[#3157B7]/60"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                <Moon
                  className="h-4 w-4 text-[#3157B7] dark:text-[#9DB6F2]"
                  aria-hidden="true"
                />
                Dark Theme
              </span>
              {isDark ? <StatusBadge tone="settled">Active</StatusBadge> : null}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Low-glare slate dark palette with high-contrast numerals, borders,
              and semantic status indicators.
            </p>
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Theme changes apply immediately across all routes and persist for the
          current browser session (resets to Light on full page reload).
        </p>
      </CardContent>
    </Card>
  );
}
