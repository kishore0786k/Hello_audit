"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  Clock,
  LayoutDashboard,
  Settings,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { NavigationItemConfig } from "@/types/ledger";

interface NavigationItemProps {
  item: NavigationItemConfig;
  onNavigate?: () => void;
}

const ICONS: Record<NavigationItemConfig["iconName"], typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  transactions: ArrowLeftRight,
  history: Clock,
  settings: Settings,
};

export function NavigationItem({ item, onNavigate }: NavigationItemProps) {
  const pathname = usePathname();
  const isActive =
    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
  const Icon = ICONS[item.iconName];

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={isActive ? "page" : undefined}
      className={`flex items-center justify-between gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
        isActive
          ? "border-l-2 border-[#D5A343] bg-[#1B2F56] text-white"
          : "text-[#B6C5DE] hover:bg-[#17284A] hover:text-white"
      }`}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Icon
          className={`h-4 w-4 shrink-0 ${
            isActive ? "text-[#D5A343]" : "text-[#8FA1BF]"
          }`}
          aria-hidden="true"
        />
        <span className="truncate">{item.label}</span>
      </span>
      {item.planned ? (
        <StatusBadge
          tone={isActive ? "neutral" : "planned"}
          className={
            isActive
              ? "border-slate-700 bg-slate-800 text-slate-200"
              : "text-[11px]"
          }
        >
          Planned
        </StatusBadge>
      ) : null}
    </Link>
  );
}
