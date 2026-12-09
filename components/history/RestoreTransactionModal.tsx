"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, FileText } from "lucide-react";
import type { RestoreMode } from "@/components/providers/LedgerProvider";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatAuditTimestamp } from "@/lib/audit";
import {
  doesRestoringAffectSubsequentBalances,
  formatINR,
} from "@/lib/finance";
import {
  formatDescription,
  formatDisplayDate,
  formatInvoiceReference,
} from "@/lib/formatters";
import type { TransactionRecordInput } from "@/types/ledger";
import type { DateFormatOption } from "@/types/settings";

interface RestoreTransactionModalProps {
  transaction: TransactionRecordInput | null;
  activeRecords: readonly TransactionRecordInput[];
  recalculationPending: boolean;
  dateFormat?: DateFormatOption;
  onClose: () => void;
  onConfirmRestore: (id: string, mode: RestoreMode) => void;
}

export function RestoreTransactionModal({
  transaction,
  activeRecords,
  recalculationPending,
  dateFormat = "DD MMM YYYY",
  onClose,
  onConfirmRestore,
}: RestoreTransactionModalProps) {
  const [selectedMode, setSelectedMode] = useState<RestoreMode | null>(null);

  if (!transaction) return null;

  const affectsSubsequent = doesRestoringAffectSubsequentBalances(
    activeRecords,
    transaction
  );

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={onClose}
      title="Restore Deleted Transaction"
      description="Choose how this record should be restored. Select an option to review its financial impact."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {/* Transaction snapshot */}
        <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {formatDisplayDate(transaction.date, dateFormat)}
            </span>
            {transaction.deletedAt ? (
              <span className="text-slate-500 dark:text-slate-400">
                Deleted: {formatAuditTimestamp(transaction.deletedAt)}
              </span>
            ) : null}
          </div>
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {formatDescription(transaction.description)}
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            Invoice Ref:{" "}
            <span className="font-mono text-slate-700 dark:text-slate-200">
              {formatInvoiceReference(transaction.invoiceReference)}
            </span>
          </p>
          <div className="grid grid-cols-3 gap-2 border-t border-slate-200 pt-2 dark:border-slate-700">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Paid: </span>
              <span className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
                {formatINR(transaction.paidPaise)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">
                Billed:{" "}
              </span>
              <span className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
                {formatINR(transaction.billedPaise)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 dark:text-slate-400">
                Last Verified:{" "}
              </span>
              <span className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
                {typeof transaction.lastVerifiedResultingPaise === "number"
                  ? formatINR(transaction.lastVerifiedResultingPaise)
                  : "—"}
              </span>
            </div>
          </div>
        </div>

        {/* Explicit restoration mode selection */}
        <div
          role="radiogroup"
          aria-label="Restoration mode"
          className="space-y-2.5"
        >
          <button
            type="button"
            role="radio"
            aria-checked={selectedMode === "include_in_balance"}
            disabled={recalculationPending}
            onClick={() => setSelectedMode("include_in_balance")}
            className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
              recalculationPending
                ? "cursor-not-allowed border-slate-200 bg-slate-100/80 opacity-65 dark:border-slate-700 dark:bg-slate-800/60"
                : selectedMode === "include_in_balance"
                  ? "cursor-pointer border-slate-900 bg-slate-50 ring-1 ring-slate-900 dark:border-slate-100 dark:bg-slate-700/70 dark:ring-slate-100"
                  : "cursor-pointer border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-slate-500"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Option A — Restore and Include in Balance
                </span>
              </div>
              <StatusBadge tone="settled">Active Ledger</StatusBadge>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Restores this transaction as an active ledger entry and includes
              its billed and paid amounts in Supplier Credit Balance, Total
              Billed, and Total Paid.
            </p>
            {recalculationPending ? (
              <p className="mt-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                Blocked while another balance recalculation is pending.
              </p>
            ) : null}
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={selectedMode === "reference_only"}
            onClick={() => setSelectedMode("reference_only")}
            className={`w-full cursor-pointer rounded-lg border p-3.5 text-left transition-colors ${
              selectedMode === "reference_only"
                ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900 dark:border-slate-100 dark:bg-slate-700/70 dark:ring-slate-100"
                : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-slate-500"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText
                  className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-300"
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Option B — Restore for Reference Only
                </span>
              </div>
              <StatusBadge tone="neutral">Excluded from Balance</StatusBadge>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Restores this transaction as a historical reference record only.
              It remains marked Excluded from Balance and does not alter
              Supplier Credit Balance or active totals.
            </p>
          </button>
        </div>

        {selectedMode === "include_in_balance" &&
        affectsSubsequent &&
        !recalculationPending ? (
          <div className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              This transaction is dated earlier than existing active entries.
              Restoring it into the balance will place the ledger into{" "}
              <strong>Balance Pending</strong> until you confirm historical
              recalculation.
            </p>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-700">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!selectedMode}
            onClick={() => {
              if (selectedMode) {
                onConfirmRestore(transaction.id, selectedMode);
              }
            }}
          >
            {selectedMode === "include_in_balance"
              ? affectsSubsequent
                ? "Restore & Mark Balance Pending"
                : "Restore & Include in Balance"
              : selectedMode === "reference_only"
                ? "Restore for Reference Only"
                : "Select Restoration Mode"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
