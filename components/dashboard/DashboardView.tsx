"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { FinancialSummary } from "@/components/dashboard/FinancialSummary";
import { QuickTransactionForm } from "@/components/dashboard/QuickTransactionForm";
import { RecentTransactions } from "@/components/dashboard/RecentTransactions";
import { useLedger } from "@/components/providers/LedgerProvider";

export function DashboardView() {
  const {
    verifiedLedger,
    activeRecords,
    recalculationPending,
    settings,
    addTransaction,
  } = useLedger();

  return (
    <div className="space-y-6">
      {recalculationPending ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <span className="flex items-center gap-2 font-medium">
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
              aria-hidden="true"
            />
            Balance recalculation is pending. Showing last verified figures; new
            balance-changing entries are blocked.
          </span>
          <Link
            href="/transactions"
            className="font-semibold underline decoration-amber-400 underline-offset-4 hover:text-amber-950 dark:decoration-amber-500/70 dark:hover:text-white"
          >
            Review on Transactions
          </Link>
        </div>
      ) : null}

      <FinancialSummary summary={verifiedLedger.summary} />

      <QuickTransactionForm
        existingTransactions={activeRecords}
        recalculationPending={recalculationPending}
        onAddTransaction={addTransaction}
      />

      <RecentTransactions
        transactions={verifiedLedger.transactionsNewestFirst}
        totalCount={verifiedLedger.summary.transactionCount}
        dateFormat={settings.general.dateFormat}
      />
    </div>
  );
}
