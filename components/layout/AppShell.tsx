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
    <div className="min-h-screen bg-canvas lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-60 lg:shrink-0 lg:border-r lg:border-[#1E3158] xl:w-64">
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
            className="fixed inset-0 bg-[#101D38]/60 dark:bg-[#050A14]/75"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-50 w-72 max-w-[85vw] border-r border-[#1E3158] bg-[#101D38] shadow-xl">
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
        <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#1E3158] bg-[#101D38] px-4 text-[#F6F3EC] lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#D5A343]/40 bg-[#17294D] text-[#D5A343]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#F6F3EC]">
                {APP_NAME}
              </p>
              <p className="truncate text-[11px] text-[#9FB1CF]">
                {settings.supplier.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-[#243861] bg-[#162647] px-3 py-1.5 text-xs font-medium text-[#E9EFF8] hover:bg-[#1E335E]"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
            <span>Menu</span>
          </button>
        </div>

        <main className="min-w-0 w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 xl:px-10">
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
