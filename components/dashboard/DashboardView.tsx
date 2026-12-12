"use client";

import { FinancialSummary } from "@/components/dashboard/FinancialSummary";
import { MonthlyComparisonChart } from "@/components/dashboard/MonthlyComparisonChart";
import { QuickTransactionForm } from "@/components/dashboard/QuickTransactionForm";
import { RecentTransactions } from "@/components/dashboard/RecentTransactions";
import { useLedger } from "@/components/providers/LedgerProvider";

export function DashboardView() {
  const { ledger, activeRecords, settings, addTransaction } = useLedger();

  return (
    <div className="space-y-6">
      <FinancialSummary summary={ledger.summary} />

      <QuickTransactionForm
        existingTransactions={activeRecords}
        onAddTransaction={addTransaction}
      />

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <MonthlyComparisonChart transactions={activeRecords} />
        </div>
        <div className="xl:col-span-7">
          <RecentTransactions
            transactions={ledger.transactionsNewestFirst}
            totalCount={ledger.summary.transactionCount}
            dateFormat={settings.general.dateFormat}
          />
        </div>
      </div>
    </div>
  );
}
