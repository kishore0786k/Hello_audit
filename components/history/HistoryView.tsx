"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  X,
} from "lucide-react";
import { AttachmentViewerModal } from "@/components/attachments/AttachmentViewerModal";
import { ActivityHistoryPanel } from "@/components/history/ActivityHistoryPanel";
import { RecycleBinPanel } from "@/components/history/RecycleBinPanel";
import { RestoreTransactionModal } from "@/components/history/RestoreTransactionModal";
import { PageHeader } from "@/components/layout/PageHeader";
import {
  useLedger,
  type RestoreMode,
} from "@/components/providers/LedgerProvider";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { APP_NAME } from "@/constants/ledger";
import { formatINR, getBalanceStatusLabel } from "@/lib/finance";
import type { TransactionRecordInput } from "@/types/ledger";

type HistoryTab = "activity" | "recycle_bin";

export function HistoryView() {
  const {
    verifiedLedger,
    stagedLedger,
    stagedRecords,
    activeRecords,
    deletedRecords,
    referenceOnlyRecords,
    recalculationPending,
    auditEventsNewestFirst,
    settings,
    restoreTransaction,
    confirmRecalculation,
    discardPendingChanges,
  } = useLedger();

  const [activeTab, setActiveTab] = useState<HistoryTab>("activity");
  const [restoringRecord, setRestoringRecord] =
    useState<TransactionRecordInput | null>(null);
  const [viewingAttachments, setViewingAttachments] = useState<{
    record: TransactionRecordInput;
    initialAttachmentId?: string;
  } | null>(null);
  const [confirmRecalcOpen, setConfirmRecalcOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const transactionsById = useMemo(
    () => new Map(stagedRecords.map((rec) => [rec.id, rec])),
    [stagedRecords]
  );

  function handleConfirmRestore(id: string, mode: RestoreMode) {
    const outcome = restoreTransaction(id, mode);
    setRestoringRecord(null);

    if (outcome === "included_verified") {
      setFeedback(
        "Transaction restored and included in active financial balance."
      );
    } else if (outcome === "included_pending") {
      setFeedback(null);
    } else if (outcome === "reference_only") {
      setFeedback(
        "Transaction restored for reference only (Excluded from Balance)."
      );
    }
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
      "Pending historical changes discarded. Restored last verified balances."
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${APP_NAME} / History`}
        title="History"
        subtitle="Review transaction changes, audit records and deleted transactions."
        badge={
          recalculationPending ? (
            <StatusBadge tone="pending">Balance Pending</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">Local Session</StatusBadge>
          )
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
                  <StatusBadge tone="pending">Unverified Changes</StatusBadge>
                </div>
                <p className="leading-relaxed text-amber-800 dark:text-amber-200/90">
                  A historical transaction edit or restoration requires
                  recalculation. New balance-changing operations are blocked
                  until recalculation is confirmed.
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
                Discard Pending Changes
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

      {/* Section Tabs */}
      <div
        role="tablist"
        aria-label="History sections"
        className="inline-flex rounded-lg border border-token bg-surface p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "activity"}
          onClick={() => setActiveTab("activity")}
          className={`inline-flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
            activeTab === "activity"
              ? "bg-[#101D38] text-white dark:bg-[#3157B7] dark:text-white"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <span>Activity History</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
              activeTab === "activity"
                ? "bg-[#D5A343]/20 text-[#F5D68E] dark:bg-white/20 dark:text-white"
                : "bg-surface-muted text-ink-muted"
            }`}
          >
            {auditEventsNewestFirst.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "recycle_bin"}
          onClick={() => setActiveTab("recycle_bin")}
          className={`inline-flex cursor-pointer items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
            activeTab === "recycle_bin"
              ? "bg-[#101D38] text-white dark:bg-[#3157B7] dark:text-white"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <span>Recycle Bin</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
              activeTab === "recycle_bin"
                ? "bg-[#D5A343]/20 text-[#F5D68E] dark:bg-white/20 dark:text-white"
                : "bg-surface-muted text-ink-muted"
            }`}
          >
            {deletedRecords.length}
          </span>
        </button>
      </div>

      {activeTab === "activity" ? (
        <ActivityHistoryPanel
          events={auditEventsNewestFirst}
          transactionsById={transactionsById}
          onViewAttachments={(record, initialAttachmentId) =>
            setViewingAttachments({ record, initialAttachmentId })
          }
        />
      ) : (
        <RecycleBinPanel
          deletedRecords={deletedRecords}
          referenceOnlyRecords={referenceOnlyRecords}
          dateFormat={settings.general.dateFormat}
          onRestoreClick={(rec) => {
            setFeedback(null);
            setRestoringRecord(rec);
          }}
          onViewAttachments={(record) => setViewingAttachments({ record })}
        />
      )}

      {viewingAttachments ? (
        <AttachmentViewerModal
          key={`${viewingAttachments.record.id}-${viewingAttachments.initialAttachmentId ?? "first"}`}
          open={Boolean(viewingAttachments)}
          transactionDescription={viewingAttachments.record.description}
          invoiceReference={viewingAttachments.record.invoiceReference}
          attachments={viewingAttachments.record.attachments ?? []}
          initialAttachmentId={viewingAttachments.initialAttachmentId}
          onClose={() => setViewingAttachments(null)}
        />
      ) : null}

      {restoringRecord ? (
        <RestoreTransactionModal
          key={restoringRecord.id}
          transaction={restoringRecord}
          activeRecords={activeRecords}
          recalculationPending={recalculationPending}
          dateFormat={settings.general.dateFormat}
          onClose={() => setRestoringRecord(null)}
          onConfirmRestore={handleConfirmRestore}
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
            changes across all subsequent entries and update the verified
            ledger totals.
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
