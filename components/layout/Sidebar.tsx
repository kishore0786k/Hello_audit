"use client";

import { Building2, Download, ShieldCheck, X } from "lucide-react";
import { NavigationItem } from "@/components/layout/NavigationItem";
import { useLedger } from "@/components/providers/LedgerProvider";
import { APP_NAME, NAVIGATION_ITEMS } from "@/constants/ledger";

interface SidebarProps {
  onNavigate?: () => void;
  onCloseMobile?: () => void;
}

export function Sidebar({ onNavigate, onCloseMobile }: SidebarProps) {
  const { settings } = useLedger();
  return (
    <div className="flex h-full flex-col bg-[#101D38] text-[#F6F3EC]">
      <div className="flex h-16 items-center justify-between border-b border-[#1E3158] px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#D5A343]/40 bg-[#17294D] text-[#D5A343]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-[#F6F3EC]">
              {APP_NAME}
            </p>
            <p className="text-[11px] text-[#9FB1CF]">Audit Tracker</p>
          </div>
        </div>
        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-[#9FB1CF] hover:bg-[#1A2D54] hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="border-b border-[#1E3158] px-4 py-3.5">
        <p className="text-[11px] font-medium tracking-wider text-[#8FA1BF] uppercase">
          Tracked Supplier
        </p>
        <div className="mt-1.5 flex items-start gap-2 rounded-md border border-[#243861] bg-[#162647] px-2.5 py-2">
          <Building2
            className="mt-0.5 h-4 w-4 shrink-0 text-[#D5A343]"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#F6F3EC]">
              {settings.supplier.name}
            </p>
            <p className="text-[11px] text-[#9FB1CF]">
              {settings.supplier.code} • Single-supplier ledger
            </p>
          </div>
        </div>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-1.5 px-3 py-4">
        {NAVIGATION_ITEMS.map((item) => (
          <NavigationItem
            key={item.href}
            item={item}
            onNavigate={onNavigate}
          />
        ))}
        <a
          href="/download"
          className="mt-3 flex items-center gap-2.5 rounded-md border border-[#D5A343]/35 bg-[#17294D] px-3 py-2.5 text-sm font-medium text-[#F6F3EC] transition-colors hover:bg-[#1E335E]"
        >
          <Download className="h-4 w-4 shrink-0 text-[#D5A343]" aria-hidden="true" />
          <span>Download for Windows</span>
        </a>
      </nav>

      <div className="border-t border-[#1E3158] p-4">
        <div className="rounded-md border border-[#243861] bg-[#162647] p-3">
          <p className="text-xs font-medium text-[#E9EFF8]">
            Frontend Prototype
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-[#9FB1CF]">
            In-memory local session. Changes reset on page reload.
          </p>
        </div>
      </div>
    </div>
  );
}
