"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Plus, X } from "lucide-react";
import { AttachmentViewerModal } from "@/components/attachments/AttachmentViewerModal";
import { PageHeader } from "@/components/layout/PageHeader";
import { useLedger } from "@/components/providers/LedgerProvider";
import { DeleteTransactionModal } from "@/components/transactions/DeleteTransactionModal";
import { TransactionFiltersBar } from "@/components/transactions/TransactionFiltersBar";
import { TransactionFormModal } from "@/components/transactions/TransactionFormModal";
import { TransactionRegister } from "@/components/transactions/TransactionRegister";
import { TransactionsSummary } from "@/components/transactions/TransactionsSummary";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { APP_NAME } from "@/constants/ledger";
import { filterTransactions } from "@/lib/finance";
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
    storageMode,
    ledger,
    activeRecords,
    deletedRecords,
    settings,
    addTransaction,
    updateTransaction,
    softDeleteTransaction,
  } = useLedger();

  const [filters, setFilters] = useState<TransactionFilters>(DEFAULT_FILTERS);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<LedgerTransaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<LedgerTransaction | null>(null);
  const [viewingAttachmentsTx, setViewingAttachmentsTx] =
    useState<LedgerTransaction | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const hasActiveFilters = Boolean(
    filters.search.trim() ||
      filters.startDate ||
      filters.endDate ||
      filters.type !== "all" ||
      filters.status !== "all"
  );

  const filteredTransactions = useMemo(
    () => filterTransactions(ledger.transactionsNewestFirst, filters),
    [ledger.transactionsNewestFirst, filters]
  );

  function handleAddSave(payload: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments: InvoiceAttachment[];
  }) {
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
  }) {
    if (!editingTx) return;
    updateTransaction(editingTx.id, payload);
    setEditingTx(null);
    setFeedback("Transaction updated and balances recalculated.");
  }

  function handleConfirmDelete(id: string) {
    softDeleteTransaction(id);
    setDeletingTx(null);
    setFeedback(
      "Transaction moved to Recycle Bin and excluded from active balances."
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${APP_NAME} / Transactions`}
        title="Transactions"
        subtitle="Manage supplier bills, payments, invoice references, and running balances."
        badge={
          <StatusBadge tone="neutral">
            {storageMode === "cloud" ? "Supabase Cloud" : "Persistent SQLite"}
          </StatusBadge>
        }
        actions={
          <Button
            title="Add a new supplier transaction"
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
        summary={ledger.summary}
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
          onClose={() => setAddModalOpen(false)}
          onSave={handleAddSave}
        />
      ) : null}

      {editingTx ? (
        <TransactionFormModal
          key={`edit-transaction-${editingTx.id}`}
          open={Boolean(editingTx)}
          mode="edit"
          initialTransaction={editingTx}
          activeRecords={activeRecords}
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
    </div>
  );
}
