"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatINR, getTransactionTypeLabel } from "@/lib/finance";
import {
  formatDescription,
  formatDisplayDate,
  formatInvoiceReference,
} from "@/lib/formatters";
import type { LedgerTransaction } from "@/types/ledger";
import type { DateFormatOption } from "@/types/settings";

interface DeleteTransactionModalProps {
  transaction: LedgerTransaction | null;
  dateFormat?: DateFormatOption;
  onClose: () => void;
  onConfirmDelete: (id: string) => void;
}

export function DeleteTransactionModal({
  transaction,
  dateFormat = "DD MMM YYYY",
  onClose,
  onConfirmDelete,
}: DeleteTransactionModalProps) {
  if (!transaction) return null;

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={onClose}
      title="Soft-Delete Transaction"
      description="Confirm removing this entry from the active supplier register."
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            This entry will be marked as deleted, removed from active ledger
            summaries and supplier credit balance calculations, and kept in
            mock state for future Recycle Bin support.
          </p>
        </div>

        <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-900/60">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">
              {formatDisplayDate(transaction.date, dateFormat)}
            </span>
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {getTransactionTypeLabel(transaction.type)}
            </span>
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
          <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-2 dark:border-slate-700">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Paid: </span>
              <span className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
                {formatINR(transaction.paidPaise)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-slate-500 dark:text-slate-400">
                Billed:{" "}
              </span>
              <span className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
                {formatINR(transaction.billedPaise)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-700">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            className="bg-red-700 hover:bg-red-800 focus-visible:ring-red-700"
            onClick={() => onConfirmDelete(transaction.id)}
          >
            Mark as Deleted
          </Button>
        </div>
      </div>
    </Modal>
  );
}
