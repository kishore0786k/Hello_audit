"use client";

import { useSyncExternalStore } from "react";
import { Building2, Download, ShieldCheck, X } from "lucide-react";
import { NavigationItem } from "@/components/layout/NavigationItem";
import { useLedger } from "@/components/providers/LedgerProvider";
import { APP_NAME, NAVIGATION_ITEMS } from "@/constants/ledger";
import { isElectronRuntime } from "@/lib/electron-runtime";

const subscribeToRuntime = () => () => {};
const getServerRuntime = () => false;

interface SidebarProps {
  onNavigate?: () => void;
  onCloseMobile?: () => void;
}

export function Sidebar({ onNavigate, onCloseMobile }: SidebarProps) {
  const { settings } = useLedger();
  const isElectron = useSyncExternalStore(
    subscribeToRuntime,
    isElectronRuntime,
    getServerRuntime
  );

  return (
    <div className="flex h-full flex-col bg-sidebar text-ink">
      <div className="flex h-[76px] items-center justify-between border-b border-token px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-on-brand shadow-sm">
            <ShieldCheck className="h-[19px] w-[19px]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-ink">
              {APP_NAME}
            </p>
            <p className="text-[11px] font-medium text-ink-subtle">
              Supplier finance
            </p>
          </div>
        </div>
        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-primary lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="border-b border-token px-4 py-4">
        <p className="px-1 text-[10px] font-semibold tracking-[0.16em] text-ink-subtle uppercase">
          Tracked Supplier
        </p>
        <div className="mt-2 flex items-center gap-3 rounded-xl border border-token bg-surface px-3 py-3 shadow-sm">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sage-pale text-primary">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-ink">
              {settings.supplier.name}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-ink-subtle">
              {settings.supplier.code} <span aria-hidden="true">·</span> Personal ledger
            </p>
          </div>
        </div>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3 py-5">
        {NAVIGATION_ITEMS.map((item) => (
          <NavigationItem
            key={item.href}
            item={item}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      {!isElectron ? (
        <div className="border-t border-token p-4">
          <a
            href="/download"
            onClick={onNavigate}
            className="group flex min-h-11 items-center justify-between gap-3 rounded-xl border border-primary/15 bg-surface px-3.5 py-2.5 text-sm font-semibold text-primary-strong shadow-sm transition hover:border-primary/30 hover:bg-sage-pale focus-visible:ring-2 focus-visible:ring-primary dark:text-primary"
          >
            <span className="flex items-center gap-2.5">
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Download for Windows</span>
            </span>
            <span aria-hidden="true" className="text-ink-faint transition-transform group-hover:translate-x-0.5">↗</span>
          </a>
        </div>
      ) : null}
    </div>
  );
}
