"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { AttachmentViewerModal } from "@/components/attachments/AttachmentViewerModal";
import { PageHeader } from "@/components/layout/PageHeader";
import { useLedger } from "@/components/providers/LedgerProvider";
import { DeleteTransactionModal } from "@/components/transactions/DeleteTransactionModal";
import { TransactionFiltersBar } from "@/components/transactions/TransactionFiltersBar";
import { TransactionFormModal } from "@/components/transactions/TransactionFormModal";
import { TransactionRegister } from "@/components/transactions/TransactionRegister";
import { TransactionsSummary } from "@/components/transactions/TransactionsSummary";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { APP_NAME } from "@/constants/ledger";
import {
  filterTransactions,
  formatINR,
  getBalanceStatusLabel,
} from "@/lib/finance";
import type {
  InvoiceAttachment,
  LedgerTransaction,
  TransactionFilters,
} from "@/types/ledger";

const DEFAULT_FILTERS: TransactionFilters = {
  search: "",
  startDate: "",
  endDate: "",
  type: "all",
  status: "all",
};

export function TransactionsView() {
  const {
    verifiedLedger,
    stagedLedger,
    activeRecords,
    deletedRecords,
    recalculationPending,
    pendingEditedIdSet,
    pendingAffectedIds,
    settings,
    addTransaction,
    updateTransaction,
    softDeleteTransaction,
    confirmRecalculation,
    discardPendingChanges,
  } = useLedger();

  const [filters, setFilters] = useState<TransactionFilters>(DEFAULT_FILTERS);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<LedgerTransaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<LedgerTransaction | null>(null);
  const [viewingAttachmentsTx, setViewingAttachmentsTx] =
    useState<LedgerTransaction | null>(null);
  const [confirmRecalcOpen, setConfirmRecalcOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const hasActiveFilters = Boolean(
    filters.search.trim() ||
      filters.startDate ||
      filters.endDate ||
      filters.type !== "all" ||
      filters.status !== "all"
  );

  const filteredTransactions = useMemo(
    () => filterTransactions(stagedLedger.transactionsNewestFirst, filters),
    [stagedLedger.transactionsNewestFirst, filters]
  );

  function handleAddSave(payload: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments: InvoiceAttachment[];
  }) {
    if (recalculationPending) return;
    addTransaction(payload);
    setAddModalOpen(false);
    setFeedback("Transaction added to register and balances updated.");
  }

  function handleEditSave(payload: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments: InvoiceAttachment[];
    requiresRecalculation: boolean;
  }) {
    if (!editingTx) return;

    const outcome = updateTransaction(editingTx.id, payload);
    setEditingTx(null);

    if (outcome === "pending") {
      setFeedback(null);
    } else if (outcome === "metadata_while_pending") {
      setFeedback(
        "Description and invoice reference updated. Balance recalculation remains pending."
      );
    } else {
      setFeedback("Transaction updated and balances verified.");
    }
  }

  function handleConfirmDelete(id: string) {
    if (recalculationPending) return;
    const tx = stagedLedger.transactionsNewestFirst.find((t) => t.id === id);
    softDeleteTransaction(id, tx?.resultingOutstandingPaise ?? null);
    setDeletingTx(null);
    setFeedback(
      "Transaction marked as deleted and excluded from active balances."
    );
  }

  function handleConfirmRecalculation() {
    confirmRecalculation();
    setConfirmRecalcOpen(false);
    setFeedback(
      "All historical running balances recalculated and verified (local preview)."
    );
  }

  function handleDiscardPending() {
    discardPendingChanges();
    setFeedback(
      "Pending historical edits discarded. Restored last verified balances."
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${APP_NAME} / Transactions`}
        title="Transactions"
        subtitle="Manage supplier bills, payments, invoice references, and running balances."
        badge={
          recalculationPending ? (
            <StatusBadge tone="pending">Balance Pending</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">Local Session</StatusBadge>
          )
        }
        actions={
          <Button
            disabled={recalculationPending}
            title={
              recalculationPending
                ? "Confirm balance recalculation before adding new transactions"
                : "Add a new supplier transaction"
            }
            onClick={() => {
              setFeedback(null);
              setAddModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Transaction
          </Button>
        }
      />

      {recalculationPending ? (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 sm:p-5 dark:border-amber-700/60 dark:bg-amber-950/50"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400"
                aria-hidden="true"
              />
              <div className="space-y-1 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold">
                    Balance Recalculation Pending
                  </p>
                  <StatusBadge tone="pending">Unverified Edits</StatusBadge>
                </div>
                <p className="leading-relaxed text-amber-800 dark:text-amber-200/90">
                  A historical transaction change requires recalculation. New
                  balance-changing transactions and deletions are blocked until
                  recalculation is confirmed. Description and
                  invoice-reference-only edits remain permitted.
                </p>
                <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-xs">
                  <span>
                    Last Verified Balance:{" "}
                    <strong className="tabular-nums text-amber-950 dark:text-amber-100">
                      {formatINR(
                        verifiedLedger.summary.outstandingPayablePaise
                      )}
                    </strong>
                  </span>
                  <span>
                    Unverified Preview:{" "}
                    <strong className="tabular-nums text-amber-950 dark:text-amber-100">
                      {formatINR(stagedLedger.summary.outstandingPayablePaise)}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDiscardPending}
              >
                Discard Pending Edits
              </Button>
              <Button size="sm" onClick={() => setConfirmRecalcOpen(true)}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Confirm &amp; Recalculate Balances
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {feedback ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
              aria-hidden="true"
            />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <TransactionsSummary
        verifiedSummary={verifiedLedger.summary}
        recalculationPending={recalculationPending}
        deletedCount={deletedRecords.length}
      />

      <TransactionFiltersBar
        filters={filters}
        totalActiveCount={activeRecords.length}
        matchingCount={filteredTransactions.length}
        hasActiveFilters={hasActiveFilters}
        onChange={setFilters}
        onReset={() => setFilters(DEFAULT_FILTERS)}
      />

      <TransactionRegister
        transactions={filteredTransactions}
        totalActiveCount={activeRecords.length}
        hasActiveFilters={hasActiveFilters}
        recalculationPending={recalculationPending}
        pendingAffectedIds={pendingAffectedIds}
        pendingEditedIds={pendingEditedIdSet}
        dateFormat={settings.general.dateFormat}
        onEdit={(tx) => {
          setFeedback(null);
          setEditingTx(tx);
        }}
        onDelete={(tx) => {
          setFeedback(null);
          setDeletingTx(tx);
        }}
        onViewAttachments={(tx) => setViewingAttachmentsTx(tx)}
        onAddClick={() => {
          setFeedback(null);
          setAddModalOpen(true);
        }}
        onClearFilters={() => setFilters(DEFAULT_FILTERS)}
      />

      {addModalOpen ? (
        <TransactionFormModal
          key="add-transaction-modal"
          open={addModalOpen}
          mode="add"
          activeRecords={activeRecords}
          recalculationPending={recalculationPending}
          onClose={() => setAddModalOpen(false)}
          onSave={handleAddSave}
        />
      ) : null}

      {editingTx ? (
        <TransactionFormModal
          key={`edit-transaction-${editingTx.id}-${recalculationPending ? "locked" : "open"}`}
          open={Boolean(editingTx)}
          mode="edit"
          initialTransaction={editingTx}
          activeRecords={activeRecords}
          recalculationPending={recalculationPending}
          onClose={() => setEditingTx(null)}
          onSave={handleEditSave}
        />
      ) : null}

      <DeleteTransactionModal
        transaction={deletingTx}
        dateFormat={settings.general.dateFormat}
        onClose={() => setDeletingTx(null)}
        onConfirmDelete={handleConfirmDelete}
      />

      {viewingAttachmentsTx ? (
        <AttachmentViewerModal
          key={viewingAttachmentsTx.id}
          open={Boolean(viewingAttachmentsTx)}
          transactionDescription={viewingAttachmentsTx.description}
          invoiceReference={viewingAttachmentsTx.invoiceReference}
          attachments={viewingAttachmentsTx.attachments ?? []}
          onClose={() => setViewingAttachmentsTx(null)}
        />
      ) : null}

      <Modal
        open={confirmRecalcOpen}
        onClose={() => setConfirmRecalcOpen(false)}
        title="Confirm Balance Recalculation"
        description="Atomically recalculate all chronological running balances in local mock state."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Confirming recalculation will apply your pending historical
            transaction changes across all subsequent entries and update the
            verified ledger totals. (Prototype note: stored in browser memory
            only.)
          </p>

          <div className="space-y-2.5 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-900/60">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">
                Last Verified Balance
              </span>
              <span className="font-medium tabular-nums text-slate-700 dark:text-slate-200">
                {formatINR(verifiedLedger.summary.outstandingPayablePaise)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2 dark:border-slate-700">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Recalculated Balance
              </span>
              <span className="flex items-center gap-2">
                <strong className="text-sm tabular-nums text-slate-900 dark:text-slate-100">
                  {formatINR(stagedLedger.summary.outstandingPayablePaise)}
                </strong>
                <StatusBadge tone={stagedLedger.summary.outstandingStatus}>
                  {getBalanceStatusLabel(
                    stagedLedger.summary.outstandingStatus
                  )}
                </StatusBadge>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
              <span>Recalculated Billed / Paid</span>
              <span className="tabular-nums">
                {formatINR(stagedLedger.summary.totalBilledPaise)} /{" "}
                {formatINR(stagedLedger.summary.totalPaidPaise)}
              </span>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-700">
            <Button
              variant="secondary"
              onClick={() => setConfirmRecalcOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleConfirmRecalculation}>
              Confirm &amp; Recalculate
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
