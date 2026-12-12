"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { AttachmentViewerModal } from "@/components/attachments/AttachmentViewerModal";
import { ActivityHistoryPanel } from "@/components/history/ActivityHistoryPanel";
import { RecycleBinPanel } from "@/components/history/RecycleBinPanel";
import { RestoreTransactionModal } from "@/components/history/RestoreTransactionModal";
import { PageHeader } from "@/components/layout/PageHeader";
import { useLedger } from "@/components/providers/LedgerProvider";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { APP_NAME } from "@/constants/ledger";
import type { TransactionRecordInput } from "@/types/ledger";

type HistoryTab = "activity" | "recycle_bin";

export function HistoryView() {
  const {
    storageMode,
    records,
    deletedRecords,
    auditEventsNewestFirst,
    settings,
    restoreTransaction,
  } = useLedger();

  const [activeTab, setActiveTab] = useState<HistoryTab>("activity");
  const [restoringRecord, setRestoringRecord] =
    useState<TransactionRecordInput | null>(null);
  const [viewingAttachments, setViewingAttachments] = useState<{
    record: TransactionRecordInput;
    initialAttachmentId?: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const transactionsById = useMemo(
    () => new Map(records.map((rec) => [rec.id, rec])),
    [records]
  );

  function handleConfirmRestore(id: string) {
    restoreTransaction(id);
    setRestoringRecord(null);
    setFeedback(
      "Transaction restored from Recycle Bin and balances recalculated."
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${APP_NAME} / History`}
        title="History"
        subtitle="Review transaction changes, audit records and deleted transactions."
        badge={
          <StatusBadge tone="neutral">
            {storageMode === "cloud" ? "Supabase Cloud" : "Persistent SQLite"}
          </StatusBadge>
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
          referenceOnlyRecords={[]}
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
          dateFormat={settings.general.dateFormat}
          onClose={() => setRestoringRecord(null)}
          onConfirmRestore={handleConfirmRestore}
        />
      ) : null}
    </div>
  );
}
