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
      className={`group relative flex min-h-11 items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
        isActive
          ? "bg-sage text-primary-strong dark:text-ink"
          : "text-ink-muted hover:bg-surface hover:text-ink"
      }`}
    >
      {isActive ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-primary"
        />
      ) : null}
      <span className="flex min-w-0 items-center gap-2.5">
        <Icon
          className={`h-4 w-4 shrink-0 ${
            isActive ? "text-primary" : "text-ink-faint group-hover:text-primary"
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
