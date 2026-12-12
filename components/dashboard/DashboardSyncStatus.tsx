"use client";

import { Cloud, Database } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useLedger } from "@/components/providers/LedgerProvider";

export function DashboardSyncStatus() {
  const { storageMode, isSyncing, syncError } = useLedger();

  if (storageMode === "sqlite") {
    return (
      <StatusBadge tone="neutral" className="gap-1.5">
        <Database className="h-3.5 w-3.5" aria-hidden="true" />
        Local database
      </StatusBadge>
    );
  }

  const tone = syncError ? "danger" : isSyncing ? "pending" : "settled";
  const label = syncError ? "Sync needs attention" : isSyncing ? "Syncing changes" : "Cloud synced";

  return (
    <StatusBadge tone={tone} className="gap-1.5" title={syncError ?? undefined}>
      <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </StatusBadge>
  );
}
