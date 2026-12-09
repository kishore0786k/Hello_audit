import { ArrowDownLeft, ArrowUpRight, ListChecks, Wallet } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { SummaryCard } from "@/components/ui/SummaryCard";
import {
  formatINR,
  getBalanceInterpretationText,
  getBalanceStatusLabel,
} from "@/lib/finance";
import type { LedgerSummary } from "@/types/ledger";

interface FinancialSummaryProps {
  summary: LedgerSummary;
}

export function FinancialSummary({ summary }: FinancialSummaryProps) {
  const statusLabel = getBalanceStatusLabel(summary.outstandingStatus);
  const interpretation = getBalanceInterpretationText(
    summary.outstandingPayablePaise
  );

  return (
    <section aria-label="Financial overview" className="space-y-3">
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
        {/* Primary Hero Metric: Supplier Credit Balance */}
        <div className="flex flex-col justify-between rounded-lg border border-[#1E3158] border-t-2 border-t-[#D5A343] bg-[#101D38] p-5 text-[#F6F3EC] shadow-xs sm:p-6 lg:col-span-5 dark:border-[#243861] dark:border-t-[#E4B65D] dark:bg-[#142446]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-semibold tracking-wider text-[#C7D3E6] uppercase">
                  Supplier Credit Balance
                </p>
                <StatusBadge
                  tone={summary.outstandingStatus}
                  className="shadow-none"
                >
                  {statusLabel}
                </StatusBadge>
              </div>
              <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums text-white sm:text-[34px]">
                {formatINR(summary.outstandingPayablePaise)}
              </p>
            </div>
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D5A343]/40 bg-[#17294D] text-[#D5A343]"
              aria-hidden="true"
            >
              <Wallet className="h-4 w-4" />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E3158] pt-3 text-xs text-[#C7D3E6] dark:border-[#243861]">
            <span>{interpretation}</span>
            <span className="text-[11px] text-[#9FB1CF]">
              Formula: Opening ₹0.00 + Paid − Billed
            </span>
          </div>
        </div>

        {/* Secondary Metrics */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
          <SummaryCard
            tone="sapphire"
            label="Total Billed"
            value={formatINR(summary.totalBilledPaise)}
            description="Cumulative supplier invoices"
            icon={<ArrowUpRight className="h-4 w-4" />}
            className="flex flex-col justify-between"
          />

          <SummaryCard
            tone="emerald"
            label="Total Paid"
            value={formatINR(summary.totalPaidPaise)}
            description="Cumulative payments made"
            icon={<ArrowDownLeft className="h-4 w-4" />}
            className="flex flex-col justify-between"
          />

          <SummaryCard
            tone="teal"
            label="Transactions"
            value={String(summary.transactionCount)}
            description="Active ledger entries"
            icon={<ListChecks className="h-4 w-4" />}
            className="flex flex-col justify-between"
          />
        </div>
      </div>
    </section>
  );
}
