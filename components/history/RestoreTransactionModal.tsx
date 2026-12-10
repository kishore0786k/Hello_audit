"use client";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatAuditTimestamp } from "@/lib/audit";
import { formatINR } from "@/lib/finance";
import {
  formatDescription,
  formatDisplayDate,
  formatInvoiceReference,
} from "@/lib/formatters";
import type { TransactionRecordInput } from "@/types/ledger";
import type { DateFormatOption } from "@/types/settings";

interface RestoreTransactionModalProps {
  transaction: TransactionRecordInput | null;
  dateFormat?: DateFormatOption;
  onClose: () => void;
  onConfirmRestore: (id: string) => void;
}

export function RestoreTransactionModal({
  transaction,
  dateFormat = "DD MMM YYYY",
  onClose,
  onConfirmRestore,
}: RestoreTransactionModalProps) {
  if (!transaction) return null;

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={onClose}
      title="Restore Deleted Transaction"
      description="Restoring this record will include it in active ledger totals and recalculate running balances."
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {formatDisplayDate(transaction.date, dateFormat)}
            </span>
            <span className="font-mono text-slate-500 dark:text-slate-400">
              {formatInvoiceReference(transaction.invoiceReference)}
            </span>
          </div>
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {formatDescription(transaction.description)}
          </p>
          <div className="flex flex-wrap gap-4 border-t border-slate-200 pt-2 tabular-nums dark:border-slate-700">
            <span>
              Paid:{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {formatINR(transaction.paidPaise)}
              </strong>
            </span>
            <span>
              Billed:{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {formatINR(transaction.billedPaise)}
              </strong>
            </span>
            {transaction.deletedAt ? (
              <span className="text-slate-500 dark:text-slate-400">
                Deleted {formatAuditTimestamp(transaction.deletedAt)}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-700">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onConfirmRestore(transaction.id)}>
            Restore Transaction
          </Button>
        </div>
      </div>
    </Modal>
  );
}
