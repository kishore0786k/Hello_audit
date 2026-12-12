import { ShieldCheck } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { APP_NAME } from "@/constants/ledger";

interface AboutSettingsSectionProps {
  appVersion: string;
  storageMode: "cloud" | "sqlite";
}

export function AboutSettingsSection({
  appVersion,
  storageMode,
}: AboutSettingsSectionProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>About {APP_NAME}</CardTitle>
            <CardDescription>
              Application metadata, storage mode, and technology stack.
            </CardDescription>
          </div>
          <StatusBadge tone="neutral">
            {storageMode === "cloud" ? "Supabase Cloud" : "Persistent SQLite"}
          </StatusBadge>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {APP_NAME}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Private single-user Supplier Transaction Audit Tracker for
              reconciling billed amounts, payments, invoice references, audit
              history, and supplier credit balance with one supplier.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2 dark:border-slate-700/80">
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/60">
            <dt className="text-slate-500 dark:text-slate-400">
              Application Version
            </dt>
            <dd className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
              v{appVersion}
            </dd>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/60">
            <dt className="text-slate-500 dark:text-slate-400">
              Implementation Status
            </dt>
            <dd className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
              {storageMode === "cloud"
                ? "Authenticated Supabase PostgreSQL"
                : "Persistent local SQLite database"}
            </dd>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900/60">
            <dt className="text-slate-500 dark:text-slate-400">
              Frontend Technology Stack
            </dt>
            <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
              Next.js (App Router), React, TypeScript, Tailwind CSS, Lucide React
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}
