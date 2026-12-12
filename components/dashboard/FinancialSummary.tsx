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
    <section aria-label="Financial overview" className="grid gap-4 lg:grid-cols-5">
      <div className="flex min-h-[176px] flex-col justify-between rounded-2xl border border-forest-deep bg-forest-deep p-5 text-on-brand shadow-card sm:p-6 lg:col-span-2">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-white/75 uppercase">
                Supplier Credit Balance
              </p>
              <StatusBadge tone={summary.outstandingStatus} className="shadow-none">
                {statusLabel}
              </StatusBadge>
            </div>
            <p className="mt-4 break-words text-[clamp(1.55rem,3vw,2.15rem)] leading-tight font-semibold tracking-[-0.035em] tabular-nums text-white">
              {formatINR(summary.outstandingPayablePaise)}
            </p>
            <p className="mt-2 text-sm text-white/80">{interpretation}</p>
          </div>
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-gold"
            aria-hidden="true"
          >
            <Wallet className="h-5 w-5" />
          </div>
        </div>
        <p className="mt-5 border-t border-white/15 pt-3 text-xs text-white/65">
          Running balance · Opening ₹0.00 + Paid − Billed
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 lg:col-span-3">
        <SummaryCard
          tone="sapphire"
          label="Total Billed"
          value={formatINR(summary.totalBilledPaise)}
          description="Supplier invoices"
          icon={<ArrowUpRight className="h-[18px] w-[18px]" />}
          className="min-h-[176px]"
        />
        <SummaryCard
          tone="emerald"
          label="Total Paid"
          value={formatINR(summary.totalPaidPaise)}
          description="Payments made"
          icon={<ArrowDownLeft className="h-[18px] w-[18px]" />}
          className="min-h-[176px]"
        />
        <SummaryCard
          tone="teal"
          label="Active Transactions"
          value={String(summary.transactionCount)}
          description="Confirmed ledger entries"
          icon={<ListChecks className="h-[18px] w-[18px]" />}
          className="min-h-[176px]"
        />
      </div>
    </section>
  );
}
