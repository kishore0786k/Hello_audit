"use client";

import { useMemo, useState } from "react";
import { Paperclip, RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatAuditTimestamp } from "@/lib/audit";
import {
  deriveTransactionType,
  formatINR,
  getTransactionTypeLabel,
} from "@/lib/finance";
import {
  formatDescription,
  formatDisplayDate,
  formatInvoiceReference,
} from "@/lib/formatters";
import type { TransactionRecordInput, TransactionType } from "@/types/ledger";
import type { DateFormatOption } from "@/types/settings";

interface RecycleBinPanelProps {
  deletedRecords: readonly TransactionRecordInput[];
  referenceOnlyRecords: readonly TransactionRecordInput[];
  dateFormat?: DateFormatOption;
  onRestoreClick: (record: TransactionRecordInput) => void;
  onViewAttachments: (record: TransactionRecordInput) => void;
}

interface RecycleFilters {
  search: string;
  startDate: string;
  endDate: string;
  type: TransactionType | "all";
}

const DEFAULT_RECYCLE_FILTERS: RecycleFilters = {
  search: "",
  startDate: "",
  endDate: "",
  type: "all",
};

export function RecycleBinPanel({
  deletedRecords,
  referenceOnlyRecords,
  dateFormat = "DD MMM YYYY",
  onRestoreClick,
  onViewAttachments,
}: RecycleBinPanelProps) {
  const [filters, setFilters] = useState<RecycleFilters>(
    DEFAULT_RECYCLE_FILTERS
  );

  const isDateRangeInvalid =
    Boolean(filters.startDate) &&
    Boolean(filters.endDate) &&
    filters.startDate > filters.endDate;

  const hasActiveFilters = Boolean(
    filters.search.trim() ||
      filters.startDate ||
      filters.endDate ||
      filters.type !== "all"
  );

  const filteredDeleted = useMemo(() => {
    if (isDateRangeInvalid) return [];

    const query = filters.search.trim().toLowerCase();

    return deletedRecords.filter((rec) => {
      if (query.length > 0) {
        const descMatch = rec.description.toLowerCase().includes(query);
        const refMatch = (rec.invoiceReference ?? "")
          .toLowerCase()
          .includes(query);
        if (!descMatch && !refMatch) return false;
      }

      if (filters.startDate && rec.date < filters.startDate) return false;
      if (filters.endDate && rec.date > filters.endDate) return false;

      if (filters.type !== "all") {
        const recType = deriveTransactionType(rec.billedPaise, rec.paidPaise);
        if (recType !== filters.type) return false;
      }

      return true;
    });
  }, [deletedRecords, filters, isDateRangeInvalid]);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-12">
            <div className="md:col-span-2 xl:col-span-5">
              <FormField
                id="recycle-search"
                label="Search deleted description or invoice ref"
              >
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <Input
                    id="recycle-search"
                    type="search"
                    placeholder="Search e.g., INV-8892, courier..."
                    value={filters.search}
                    className="pl-9"
                    onChange={(e) =>
                      setFilters({ ...filters, search: e.target.value })
                    }
                  />
                </div>
              </FormField>
            </div>

            <div className="xl:col-span-3">
              <FormField id="recycle-type" label="Transaction type">
                <Select
                  id="recycle-type"
                  value={filters.type}
                  onChange={(e) =>
                    setFilters({
                      ...filters,
                      type: e.target.value as RecycleFilters["type"],
                    })
                  }
                >
                  <option value="all">All types</option>
                  <option value="payment">Payment only</option>
                  <option value="billing">Billing only</option>
                  <option value="combined">Payment &amp; Billing</option>
                </Select>
              </FormField>
            </div>

            <div className="xl:col-span-2">
              <FormField
                id="recycle-start-date"
                label="Start date"
                error={
                  isDateRangeInvalid
                    ? "Must not be later than end date."
                    : undefined
                }
              >
                <Input
                  id="recycle-start-date"
                  type="date"
                  value={filters.startDate}
                  max={filters.endDate || undefined}
                  hasError={isDateRangeInvalid}
                  onChange={(e) =>
                    setFilters({ ...filters, startDate: e.target.value })
                  }
                />
              </FormField>
            </div>

            <div className="xl:col-span-2">
              <FormField
                id="recycle-end-date"
                label="End date"
                error={
                  isDateRangeInvalid
                    ? "Must not be earlier than start date."
                    : undefined
                }
              >
                <Input
                  id="recycle-end-date"
                  type="date"
                  value={filters.endDate}
                  min={filters.startDate || undefined}
                  hasError={isDateRangeInvalid}
                  onChange={(e) =>
                    setFilters({ ...filters, endDate: e.target.value })
                  }
                />
              </FormField>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-700/80">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <span>
                Showing{" "}
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {filteredDeleted.length}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {deletedRecords.length}
                </span>{" "}
                deleted transactions
              </span>
              {isDateRangeInvalid ? (
                <span className="ml-2 font-medium text-red-600 dark:text-red-400">
                  • Invalid date range
                </span>
              ) : null}
            </div>

            <Button
              variant="secondary"
              size="sm"
              disabled={!hasActiveFilters}
              onClick={() => setFilters(DEFAULT_RECYCLE_FILTERS)}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Clear filters
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recycle Bin</CardTitle>
          <CardDescription>
            Soft-deleted entries are excluded from active financial summaries
            and Supplier Credit Balance. Permanent deletion is disabled.
          </CardDescription>
        </CardHeader>

        {deletedRecords.length === 0 ? (
          <CardContent>
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Recycle Bin is empty. Soft-deleted transactions will appear here.
            </p>
          </CardContent>
        ) : filteredDeleted.length === 0 ? (
          <CardContent>
            <div className="py-8 text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {isDateRangeInvalid
                  ? "Invalid date range selected"
                  : "No deleted transactions match your search or filters"}
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => setFilters(DEFAULT_RECYCLE_FILTERS)}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear filters
              </Button>
            </div>
          </CardContent>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-token bg-surface-subtle text-[11px] font-semibold tracking-wider uppercase text-ink-subtle">
                    <th scope="col" className="px-4 py-3 xl:px-5">
                      Tx Date
                    </th>
                    <th scope="col" className="px-3 py-3 xl:px-4">
                      Description
                    </th>
                    <th scope="col" className="px-3 py-3 xl:px-4">
                      Invoice Ref
                    </th>
                    <th scope="col" className="px-3 py-3 text-right xl:px-4">
                      Paid
                    </th>
                    <th scope="col" className="px-3 py-3 text-right xl:px-4">
                      Billed
                    </th>
                    <th scope="col" className="px-3 py-3 text-right xl:px-4">
                      Last Verified Balance
                    </th>
                    <th scope="col" className="px-3 py-3 xl:px-4">
                      Deleted
                    </th>
                    <th scope="col" className="px-3 py-3 xl:px-4">
                      Inclusion
                    </th>
                    <th scope="col" className="px-4 py-3 text-right xl:px-5">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-token-subtle">
                  {filteredDeleted.map((rec) => {
                    const txType = deriveTransactionType(
                      rec.billedPaise,
                      rec.paidPaise
                    );
                    const invoiceRef = formatInvoiceReference(
                      rec.invoiceReference
                    );

                    return (
                      <tr
                        key={rec.id}
                        className="transition-colors hover:bg-surface-subtle"
                      >
                        <td className="px-4 py-3.5 align-top text-[13px] whitespace-nowrap tabular-nums text-slate-600 xl:px-5 dark:text-slate-300">
                          {formatDisplayDate(rec.date, dateFormat)}
                        </td>
                        <td className="px-3 py-3.5 align-top xl:px-4">
                          <p className="text-sm font-medium break-words text-slate-900 dark:text-slate-100">
                            {formatDescription(rec.description)}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span>{getTransactionTypeLabel(txType)}</span>
                            {(rec.attachments?.length ?? 0) > 0 ? (
                              <button
                                type="button"
                                onClick={() => onViewAttachments(rec)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                              >
                                <Paperclip
                                  className="h-3 w-3 text-slate-500 dark:text-slate-300"
                                  aria-hidden="true"
                                />
                                <span>
                                  View Invoice ({rec.attachments?.length})
                                </span>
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
                        <td className="px-3 py-3.5 align-top text-right text-[13px] whitespace-nowrap tabular-nums text-slate-700 xl:px-4 dark:text-slate-300">
                          {rec.paidPaise > 0 ? formatINR(rec.paidPaise) : "—"}
                        </td>
                        <td className="px-3 py-3.5 align-top text-right text-[13px] whitespace-nowrap tabular-nums text-slate-700 xl:px-4 dark:text-slate-300">
                          {rec.billedPaise > 0
                            ? formatINR(rec.billedPaise)
                            : "—"}
                        </td>
                        <td className="px-3 py-3.5 align-top text-right text-[13px] font-medium whitespace-nowrap tabular-nums text-slate-800 xl:px-4 dark:text-slate-200">
                          {typeof rec.lastVerifiedResultingPaise === "number"
                            ? formatINR(rec.lastVerifiedResultingPaise)
                            : "—"}
                        </td>
                        <td className="px-3 py-3.5 align-top text-xs whitespace-nowrap text-slate-500 xl:px-4 dark:text-slate-400">
                          {rec.deletedAt
                            ? formatAuditTimestamp(rec.deletedAt)
                            : "—"}
                        </td>
                        <td className="px-3 py-3.5 align-top whitespace-nowrap xl:px-4">
                          <StatusBadge tone="payable">
                            Deleted • Excluded
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3.5 align-top text-right whitespace-nowrap xl:px-5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => onRestoreClick(rec)}
                          >
                            Restore
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Cards */}
            <ul className="divide-y divide-slate-100 lg:hidden dark:divide-slate-700/80">
              {filteredDeleted.map((rec) => {
                const txType = deriveTransactionType(
                  rec.billedPaise,
                  rec.paidPaise
                );
                return (
                  <li key={rec.id} className="space-y-3 px-4 py-4 sm:px-6">
                    <div className="flex items-start justify-between gap-2.5">
                      <div>
                        <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDisplayDate(rec.date, dateFormat)} •{" "}
                          {getTransactionTypeLabel(txType)}
                        </p>
                        <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                          {formatDescription(rec.description)}
                        </p>
                      </div>
                      <StatusBadge tone="payable">
                        Deleted • Excluded
                      </StatusBadge>
                    </div>

                    <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <p>
                        Invoice Ref:{" "}
                        <span className="font-mono text-slate-700 dark:text-slate-200">
                          {formatInvoiceReference(rec.invoiceReference)}
                        </span>
                      </p>
                      <p>
                        Deleted:{" "}
                        <span className="text-slate-700 dark:text-slate-200">
                          {rec.deletedAt
                            ? formatAuditTimestamp(rec.deletedAt)
                            : "—"}
                        </span>
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-md border border-slate-100 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/60">
                      <div>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Paid
                        </p>
                        <p className="mt-0.5 text-[13px] font-medium tabular-nums text-slate-800 dark:text-slate-200">
                          {rec.paidPaise > 0 ? formatINR(rec.paidPaise) : "—"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Billed
                        </p>
                        <p className="mt-0.5 text-[13px] font-medium tabular-nums text-slate-800 dark:text-slate-200">
                          {rec.billedPaise > 0
                            ? formatINR(rec.billedPaise)
                            : "—"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Last Verified
                        </p>
                        <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {typeof rec.lastVerifiedResultingPaise === "number"
                            ? formatINR(rec.lastVerifiedResultingPaise)
                            : "—"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {(rec.attachments?.length ?? 0) > 0 ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onViewAttachments(rec)}
                        >
                          <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                          View Invoice ({rec.attachments?.length})
                        </Button>
                      ) : (
                        <span />
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onRestoreClick(rec)}
                      >
                        Restore
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      {/* Restored for Reference Only records */}
      {referenceOnlyRecords.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Reference-Only Restored Records</CardTitle>
            <CardDescription>
              Transactions restored for historical reference only. They remain
              excluded from active financial calculations.
            </CardDescription>
          </CardHeader>
          <ul className="divide-y divide-slate-100 dark:divide-slate-700/80">
            {referenceOnlyRecords.map((rec) => (
              <li
                key={rec.id}
                className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {formatDisplayDate(rec.date, dateFormat)}
                    </span>
                    <StatusBadge tone="neutral">
                      Excluded from Balance
                    </StatusBadge>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {rec.description}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Invoice Ref:{" "}
                    <span className="font-mono text-slate-700 dark:text-slate-200">
                      {formatInvoiceReference(rec.invoiceReference)}
                    </span>
                    {rec.restoredAt
                      ? ` • Restored ${formatAuditTimestamp(rec.restoredAt)}`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums text-slate-700 dark:text-slate-300">
                  <span>Paid: {formatINR(rec.paidPaise)}</span>
                  <span>Billed: {formatINR(rec.billedPaise)}</span>
                  {(rec.attachments?.length ?? 0) > 0 ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onViewAttachments(rec)}
                    >
                      <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                      View Invoice ({rec.attachments?.length})
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
