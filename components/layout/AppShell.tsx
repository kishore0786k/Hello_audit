"use client";

import { useState, type ReactNode } from "react";
import { AlertTriangle, Menu, ShieldCheck, X } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { ElectronUpdateBanner } from "@/components/layout/ElectronUpdateBanner";
import { useLedger } from "@/components/providers/LedgerProvider";
import { APP_NAME } from "@/constants/ledger";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { settings, syncError, clearSyncError } = useLedger();

  return (
    <div className="min-h-screen bg-canvas text-ink lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-token">
        <Sidebar />
      </aside>

      {/* Mobile drawer overlay */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-forest-deep/50 backdrop-blur-[2px] dark:bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-50 w-72 max-w-[85vw] border-r border-token bg-sidebar shadow-xl">
            <Sidebar
              onNavigate={() => setMobileMenuOpen(false)}
              onCloseMobile={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      ) : null}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top navigation bar */}
        <div className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-token bg-sidebar px-4 text-ink lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-on-brand">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">
                {APP_NAME}
              </p>
              <p className="truncate text-[11px] text-ink-subtle">
                {settings.supplier.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-token bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
            <span>Menu</span>
          </button>
        </div>

        <main className="min-w-0 w-full max-w-[1560px] flex-1 px-4 py-5 sm:px-6 sm:py-7 lg:px-9 xl:px-12">
          <ElectronUpdateBanner />
          {syncError ? (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-900 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle
                  className="h-4 w-4 shrink-0 text-red-700 dark:text-red-400"
                  aria-hidden="true"
                />
                <span>
                  Database sync error: {syncError} Changes were reverted to the
                  last saved database state.
                </span>
              </span>
              <button
                type="button"
                onClick={clearSyncError}
                aria-label="Dismiss database error"
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-red-700 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
