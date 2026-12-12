"use client";

import { Moon, Sun } from "lucide-react";
import { useLedger } from "@/components/providers/LedgerProvider";
import { Button } from "@/components/ui/Button";

export function DashboardThemeToggle() {
  const { settings, updateTheme } = useLedger();
  const isDark = settings.appearance.theme === "dark";
  const nextTheme = isDark ? "light" : "dark";

  return (
    <Button
      variant="secondary"
      onClick={() => updateTheme(nextTheme)}
      aria-label={`Switch to ${nextTheme} theme`}
      title={`Switch to ${nextTheme} theme`}
    >
      {isDark ? (
        <Sun className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" />
      )}
      <span>{isDark ? "Light theme" : "Dark theme"}</span>
    </Button>
  );
}
