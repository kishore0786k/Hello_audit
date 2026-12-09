import Link from "next/link";
import { Paperclip } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { RECENT_TRANSACTIONS_LIMIT } from "@/constants/ledger";
import {
  formatINR,
  getBalanceStatusLabel,
  getTransactionTypeLabel,
} from "@/lib/finance";
import {
  formatDescription,
  formatDisplayDate,
  formatInvoiceReference,
} from "@/lib/formatters";
import type { LedgerTransaction } from "@/types/ledger";
import type { DateFormatOption } from "@/types/settings";

interface RecentTransactionsProps {
  transactions: readonly LedgerTransaction[];
  totalCount: number;
  dateFormat?: DateFormatOption;
}

export function RecentTransactions({
  transactions,
  totalCount,
  dateFormat = "DD MMM YYYY",
}: RecentTransactionsProps) {
  const visibleTransactions = transactions.slice(0, RECENT_TRANSACTIONS_LIMIT);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Recent Transactions</CardTitle>
          <CardDescription>
            Showing {visibleTransactions.length} of {totalCount} entries
          </CardDescription>
        </div>
        <Link
          href="/transactions"
          className="text-xs font-medium text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 dark:text-slate-300 dark:decoration-slate-600 dark:hover:text-white"
        >
          View all transactions
        </Link>
      </CardHeader>

      {visibleTransactions.length === 0 ? (
        <CardContent>
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            No transactions recorded yet. Use Quick Transaction Entry above to
            add an entry.
          </p>
        </CardContent>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-token bg-surface-subtle text-[11px] font-semibold tracking-wider uppercase text-ink-subtle">
                  <th scope="col" className="w-[120px] px-5 py-3 sm:px-6">
                    Date
                  </th>
                  <th scope="col" className="min-w-[220px] px-4 py-3">
                    Description
                  </th>
                  <th scope="col" className="w-[170px] px-4 py-3">
                    Invoice Ref
                  </th>
                  <th scope="col" className="w-[130px] px-4 py-3 text-right">
                    Paid
                  </th>
                  <th scope="col" className="w-[130px] px-4 py-3 text-right">
                    Billed
                  </th>
                  <th scope="col" className="w-[155px] px-4 py-3 text-right">
                    Resulting Balance
                  </th>
                  <th scope="col" className="w-[130px] px-5 py-3 text-right sm:px-6">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-token-subtle">
                {visibleTransactions.map((tx) => {
                  const invoiceRef = formatInvoiceReference(tx.invoiceReference);
                  const attachmentCount = tx.attachments?.length ?? 0;
                  return (
                    <tr
                      key={tx.id}
                      className="transition-colors hover:bg-surface-subtle/80"
                    >
                      <td className="px-5 py-4 text-[13px] whitespace-nowrap tabular-nums text-ink-muted sm:px-6">
                        {formatDisplayDate(tx.date, dateFormat)}
                      </td>
                      <td className="px-4 py-4">
                        <p className="text-sm font-medium text-ink">
                          {formatDescription(tx.description)}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>
                            {getTransactionTypeLabel(tx.type)}
                            {tx.isMock ? " • Sample" : " • Local entry"}
                          </span>
                          {attachmentCount > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200">
                              <Paperclip className="h-3 w-3" aria-hidden="true" />
                              {attachmentCount}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td
                        className={`px-4 py-4 font-mono text-xs whitespace-nowrap ${
                          invoiceRef === "—"
                            ? "text-slate-400 dark:text-slate-500"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {invoiceRef}
                      </td>
                      <td
                        className={`px-4 py-4 text-right text-[13px] whitespace-nowrap tabular-nums ${
                          tx.paidPaise > 0
                            ? "font-medium text-slate-800 dark:text-slate-200"
                            : "text-slate-400 dark:text-slate-500"
                        }`}
                      >
                        {tx.paidPaise > 0 ? formatINR(tx.paidPaise) : "—"}
                      </td>
                      <td
                        className={`px-4 py-4 text-right text-[13px] whitespace-nowrap tabular-nums ${
                          tx.billedPaise > 0
                            ? "font-medium text-slate-800 dark:text-slate-200"
                            : "text-slate-400 dark:text-slate-500"
                        }`}
                      >
                        {tx.billedPaise > 0 ? formatINR(tx.billedPaise) : "—"}
                      </td>
                      <td className="px-4 py-4 text-right text-[13px] font-semibold whitespace-nowrap tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(tx.resultingOutstandingPaise)}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap sm:px-6">
                        <StatusBadge tone={tx.resultingStatus}>
                          {getBalanceStatusLabel(tx.resultingStatus)}
                        </StatusBadge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile card list */}
          <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-700/80">
            {visibleTransactions.map((tx) => (
              <li key={tx.id} className="space-y-3 px-4 py-4">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {formatDisplayDate(tx.date, dateFormat)} •{" "}
                      {getTransactionTypeLabel(tx.type)}
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {formatDescription(tx.description)}
                    </p>
                  </div>
                  <StatusBadge tone={tx.resultingStatus}>
                    {getBalanceStatusLabel(tx.resultingStatus)}
                  </StatusBadge>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Invoice Ref:{" "}
                  <span className="font-mono text-slate-700 dark:text-slate-200">
                    {formatInvoiceReference(tx.invoiceReference)}
                  </span>
                </p>

                <div className="grid grid-cols-3 gap-2 rounded-md border border-slate-100 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/60">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Paid
                    </p>
                    <p
                      className={`mt-0.5 text-[13px] font-medium tabular-nums ${
                        tx.paidPaise > 0
                          ? "text-slate-800 dark:text-slate-200"
                          : "text-slate-400 dark:text-slate-500"
                      }`}
                    >
                      {tx.paidPaise > 0 ? formatINR(tx.paidPaise) : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Billed
                    </p>
                    <p
                      className={`mt-0.5 text-[13px] font-medium tabular-nums ${
                        tx.billedPaise > 0
                          ? "text-slate-800 dark:text-slate-200"
                          : "text-slate-400 dark:text-slate-500"
                      }`}
                    >
                      {tx.billedPaise > 0 ? formatINR(tx.billedPaise) : "—"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Payable
                    </p>
                    <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatINR(tx.resultingOutstandingPaise)}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
