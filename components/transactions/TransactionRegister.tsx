import { Paperclip, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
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

interface TransactionRegisterProps {
  transactions: readonly LedgerTransaction[];
  totalActiveCount: number;
  hasActiveFilters: boolean;
  recalculationPending: boolean;
  pendingAffectedIds: ReadonlySet<string>;
  pendingEditedIds: ReadonlySet<string>;
  dateFormat?: DateFormatOption;
  onEdit: (transaction: LedgerTransaction) => void;
  onDelete: (transaction: LedgerTransaction) => void;
  onViewAttachments: (transaction: LedgerTransaction) => void;
  onAddClick: () => void;
  onClearFilters: () => void;
}

export function TransactionRegister({
  transactions,
  totalActiveCount,
  hasActiveFilters,
  recalculationPending,
  pendingAffectedIds,
  pendingEditedIds,
  dateFormat = "DD MMM YYYY",
  onEdit,
  onDelete,
  onViewAttachments,
  onAddClick,
  onClearFilters,
}: TransactionRegisterProps) {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Transaction Register</CardTitle>
          <CardDescription>
            {recalculationPending
              ? "Pending recalculation — affected rows are marked until balances are confirmed."
              : "Chronological running balances calculated from ₹0.00 (newest entries shown first)."}
          </CardDescription>
        </div>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {transactions.length}{" "}
          {transactions.length === 1 ? "entry" : "entries"} displayed
        </span>
      </CardHeader>

      {totalActiveCount === 0 ? (
        <CardContent>
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No active transactions in the register
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Add a supplier bill, payment, or combined transaction to start
              tracking supplier credit balance.
            </p>
            <Button
              className="mt-4"
              size="sm"
              disabled={recalculationPending}
              onClick={onAddClick}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Transaction
            </Button>
          </div>
        </CardContent>
      ) : transactions.length === 0 ? (
        <CardContent>
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {hasActiveFilters
                ? "No transactions match your search or filters"
                : "No matching transactions found"}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Try adjusting your search query, date range, transaction type, or
              status filter.
            </p>
            {hasActiveFilters ? (
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={onClearFilters}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear filters
              </Button>
            ) : null}
          </div>
        </CardContent>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-token bg-surface-subtle text-[11px] font-semibold tracking-wider uppercase text-ink-subtle">
                  <th scope="col" className="w-[108px] px-4 py-3 xl:px-5">
                    Date
                  </th>
                  <th scope="col" className="min-w-[180px] px-3 py-3 xl:px-4">
                    Description
                  </th>
                  <th scope="col" className="w-[132px] px-3 py-3 xl:px-4">
                    Invoice Ref
                  </th>
                  <th
                    scope="col"
                    className="w-[108px] px-3 py-3 text-right xl:px-4"
                  >
                    Paid
                  </th>
                  <th
                    scope="col"
                    className="w-[108px] px-3 py-3 text-right xl:px-4"
                  >
                    Billed
                  </th>
                  <th
                    scope="col"
                    className="w-[120px] px-3 py-3 text-right leading-tight xl:px-4"
                  >
                    Resulting Balance
                  </th>
                  <th
                    scope="col"
                    className="w-[116px] px-3 py-3 text-right xl:px-4"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="w-[92px] px-4 py-3 text-right xl:px-5"
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-token-subtle">
                {transactions.map((tx) => {
                  const invoiceRef = formatInvoiceReference(tx.invoiceReference);
                  const isRowPending =
                    recalculationPending && pendingAffectedIds.has(tx.id);
                  const isRowEdited =
                    recalculationPending && pendingEditedIds.has(tx.id);
                  const attachmentCount = tx.attachments?.length ?? 0;

                  return (
                    <tr
                      key={tx.id}
                      className={`transition-colors hover:bg-surface-subtle ${
                        isRowPending ? "bg-amber-50/35 dark:bg-amber-950/25" : ""
                      }`}
                    >
                      <td className="px-4 py-3.5 align-top text-[13px] whitespace-nowrap tabular-nums text-slate-600 xl:px-5 dark:text-slate-300">
                        {formatDisplayDate(tx.date, dateFormat)}
                      </td>
                      <td className="px-3 py-3.5 align-top xl:px-4">
                        <p className="text-sm font-medium break-words text-slate-900 dark:text-slate-100">
                          {formatDescription(tx.description)}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span>
                            {getTransactionTypeLabel(tx.type)}
                            {tx.isMock ? " • Sample" : " • Local entry"}
                          </span>
                          {isRowEdited ? (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-900 uppercase dark:bg-amber-900/60 dark:text-amber-200">
                              Edited
                            </span>
                          ) : null}
                          {attachmentCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => onViewAttachments(tx)}
                              aria-label={`View ${attachmentCount} invoice attachment${attachmentCount > 1 ? "s" : ""} for ${tx.description}`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                            >
                              <Paperclip
                                className="h-3 w-3 text-slate-500 dark:text-slate-300"
                                aria-hidden="true"
                              />
                              <span>View Invoice ({attachmentCount})</span>
                            </button>
                          ) : null}
                        </div>
                      </td>
                      <td
                        className={`px-3 py-3.5 align-top font-mono text-xs break-words xl:px-4 ${
                          invoiceRef === "—"
                            ? "text-slate-400 dark:text-slate-500"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {invoiceRef}
                      </td>
                      <td
                        className={`px-3 py-3.5 align-top text-right text-[13px] whitespace-nowrap tabular-nums xl:px-4 ${
                          tx.paidPaise > 0
                            ? "font-medium text-slate-800 dark:text-slate-200"
                            : "text-slate-400 dark:text-slate-500"
                        }`}
                      >
                        {tx.paidPaise > 0 ? formatINR(tx.paidPaise) : "—"}
                      </td>
                      <td
                        className={`px-3 py-3.5 align-top text-right text-[13px] whitespace-nowrap tabular-nums xl:px-4 ${
                          tx.billedPaise > 0
                            ? "font-medium text-slate-800 dark:text-slate-200"
                            : "text-slate-400 dark:text-slate-500"
                        }`}
                      >
                        {tx.billedPaise > 0 ? formatINR(tx.billedPaise) : "—"}
                      </td>
                      <td className="px-3 py-3.5 align-top text-right text-[13px] font-semibold whitespace-nowrap tabular-nums text-slate-900 xl:px-4 dark:text-slate-100">
                        {isRowPending ? (
                          <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                            Pending
                          </span>
                        ) : (
                          formatINR(tx.resultingOutstandingPaise)
                        )}
                      </td>
                      <td className="px-3 py-3.5 align-top text-right whitespace-nowrap xl:px-4">
                        {isRowPending ? (
                          <StatusBadge tone="pending">Pending</StatusBadge>
                        ) : (
                          <StatusBadge tone={tx.resultingStatus}>
                            {getBalanceStatusLabel(tx.resultingStatus)}
                          </StatusBadge>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap xl:px-5">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Edit ${tx.description}`}
                            title="Edit transaction"
                            onClick={() => onEdit(tx)}
                            className="h-9 w-9 p-0 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={recalculationPending}
                            aria-label={`Delete ${tx.description}`}
                            title={
                              recalculationPending
                                ? "Confirm balance recalculation before deleting"
                                : "Soft-delete transaction"
                            }
                            onClick={() => onDelete(tx)}
                            className="h-9 w-9 p-0 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:hover:bg-transparent dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Card List */}
          <ul className="divide-y divide-slate-100 lg:hidden dark:divide-slate-700/80">
            {transactions.map((tx) => {
              const isRowPending =
                recalculationPending && pendingAffectedIds.has(tx.id);
              const isRowEdited =
                recalculationPending && pendingEditedIds.has(tx.id);
              const attachmentCount = tx.attachments?.length ?? 0;

              return (
                <li
                  key={tx.id}
                  className={`space-y-3 px-4 py-4 sm:px-6 ${
                    isRowPending ? "bg-amber-50/35 dark:bg-amber-950/25" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        <span>
                          {formatDisplayDate(tx.date, dateFormat)} •{" "}
                          {getTransactionTypeLabel(tx.type)}
                        </span>
                        {isRowEdited ? (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-900 uppercase dark:bg-amber-900/60 dark:text-amber-200">
                            Edited
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm font-medium break-words text-slate-900 dark:text-slate-100">
                        {formatDescription(tx.description)}
                      </p>
                    </div>
                    {isRowPending ? (
                      <StatusBadge tone="pending">Pending</StatusBadge>
                    ) : (
                      <StatusBadge tone={tx.resultingStatus}>
                        {getBalanceStatusLabel(tx.resultingStatus)}
                      </StatusBadge>
                    )}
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
                        {isRowPending ? (
                          <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                            Pending
                          </span>
                        ) : (
                          formatINR(tx.resultingOutstandingPaise)
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    {attachmentCount > 0 ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onViewAttachments(tx)}
                      >
                        <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                        View Invoice ({attachmentCount})
                      </Button>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onEdit(tx)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={recalculationPending}
                        onClick={() => onDelete(tx)}
                        className="text-red-700 hover:bg-red-50 disabled:text-slate-400 dark:text-red-400 dark:hover:bg-red-950/50 dark:disabled:text-slate-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </Button>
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
