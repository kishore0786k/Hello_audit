import Link from "next/link";
import { ArrowUpRight, Paperclip } from "lucide-react";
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
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Recent transactions</CardTitle>
          <CardDescription>
            {visibleTransactions.length} most recent of {totalCount} active entries
          </CardDescription>
        </div>
        <Link
          href="/transactions"
          className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-lg px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-sage-pale focus-visible:ring-2 focus-visible:ring-primary sm:self-auto"
        >
          View all transactions
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </CardHeader>

      {visibleTransactions.length === 0 ? (
        <CardContent>
          <div className="rounded-xl border border-dashed border-token bg-surface-muted/60 px-5 py-8 text-center">
            <p className="text-sm font-semibold text-ink">No transactions yet</p>
            <p className="mt-1 text-xs text-ink-subtle">
              Your recent supplier payments and bills will appear here.
            </p>
          </div>
        </CardContent>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-token bg-surface-subtle text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
                  <th scope="col" className="px-4 py-3 sm:px-5">Date</th>
                  <th scope="col" className="min-w-[150px] px-3 py-3">Description</th>
                  <th scope="col" className="px-3 py-3">Invoice Ref</th>
                  <th scope="col" className="px-3 py-3 text-right">Paid</th>
                  <th scope="col" className="px-3 py-3 text-right">Billed</th>
                  <th scope="col" className="px-3 py-3 text-right">Balance</th>
                  <th scope="col" className="px-4 py-3 text-right sm:px-5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-token-subtle">
                {visibleTransactions.map((transaction) => {
                  const attachmentCount = transaction.attachments?.length ?? 0;
                  return (
                    <tr key={transaction.id} className="transition-colors hover:bg-surface-subtle/60">
                      <td className="px-4 py-3.5 text-xs whitespace-nowrap tabular-nums text-ink-muted sm:px-5">
                        <time dateTime={transaction.date}>
                          {formatDisplayDate(transaction.date, dateFormat)}
                        </time>
                      </td>
                      <td className="px-3 py-3.5">
                        <p className="text-sm font-semibold text-ink">
                          {formatDescription(transaction.description)}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-subtle">
                          <span>{getTransactionTypeLabel(transaction.type)}</span>
                          {attachmentCount > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-1.5 py-0.5">
                              <Paperclip className="h-3 w-3" aria-hidden="true" />
                              {attachmentCount}
                            </span>
                          ) : null}
                        </p>
                      </td>
                      <td className="px-3 py-3.5 font-mono text-xs text-ink-muted">
                        {formatInvoiceReference(transaction.invoiceReference)}
                      </td>
                      <td className="px-3 py-3.5 text-right text-xs whitespace-nowrap tabular-nums text-ink">
                        {transaction.paidPaise > 0 ? formatINR(transaction.paidPaise) : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right text-xs whitespace-nowrap tabular-nums text-ink">
                        {transaction.billedPaise > 0 ? formatINR(transaction.billedPaise) : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right text-xs font-semibold whitespace-nowrap tabular-nums text-primary">
                        {formatINR(transaction.resultingOutstandingPaise)}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap sm:px-5">
                        <StatusBadge tone={transaction.resultingStatus}>
                          {getBalanceStatusLabel(transaction.resultingStatus)}
                        </StatusBadge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-token-subtle md:hidden">
            {visibleTransactions.map((transaction) => {
              const invoiceReference = formatInvoiceReference(
                transaction.invoiceReference
              );
              const attachmentCount = transaction.attachments?.length ?? 0;

              return (
                <li key={transaction.id} className="px-5 py-4 transition-colors hover:bg-surface-subtle/60 sm:px-6">
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
                        <time dateTime={transaction.date} className="font-medium tabular-nums text-ink-muted">
                          {formatDisplayDate(transaction.date, dateFormat)}
                        </time>
                        <span aria-hidden="true" className="text-ink-faint">·</span>
                        <span>{getTransactionTypeLabel(transaction.type)}</span>
                        {attachmentCount > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                            <Paperclip className="h-3 w-3" aria-hidden="true" />
                            {attachmentCount} {attachmentCount === 1 ? "file" : "files"}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1.5 break-words text-sm font-semibold text-ink">
                        {formatDescription(transaction.description)}
                      </p>
                      <p className="mt-1 truncate text-xs text-ink-subtle">
                        Invoice <span className="font-mono text-ink-muted">{invoiceReference}</span>
                      </p>
                    </div>
                    <StatusBadge tone={transaction.resultingStatus}>
                      {getBalanceStatusLabel(transaction.resultingStatus)}
                    </StatusBadge>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-surface-muted/75 px-3 py-2.5 sm:max-w-[680px] sm:px-4">
                    <div>
                      <p className="text-[10px] font-semibold tracking-wide text-ink-subtle uppercase">Paid</p>
                      <p className="mt-0.5 text-xs font-semibold tabular-nums text-ink">
                        {transaction.paidPaise > 0 ? formatINR(transaction.paidPaise) : "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold tracking-wide text-ink-subtle uppercase">Billed</p>
                      <p className="mt-0.5 text-xs font-semibold tabular-nums text-ink">
                        {transaction.billedPaise > 0 ? formatINR(transaction.billedPaise) : "—"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-semibold tracking-wide text-ink-subtle uppercase">Balance</p>
                      <p className="mt-0.5 text-xs font-semibold tabular-nums text-primary">
                        {formatINR(transaction.resultingOutstandingPaise)}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}
