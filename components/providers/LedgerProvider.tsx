"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_APP_SETTINGS,
  MOCK_AUDIT_EVENTS,
  MOCK_TRANSACTIONS,
} from "@/constants/ledger";
import {
  buildTransactionFieldChanges,
  sortAuditEventsNewestFirst,
} from "@/lib/audit";
import {
  compareTransactionsChronological,
  doesRestoringAffectSubsequentBalances,
  formatINR,
  recalculateLedger,
} from "@/lib/finance";
import type { LedgerBootstrapState } from "@/lib/ledger-repository";
import type { AuditEvent } from "@/types/audit";
import type {
  InvoiceAttachment,
  LedgerSummary,
  LedgerTransaction,
  TransactionRecordInput,
} from "@/types/ledger";
import type {
  AppSettings,
  BusinessSettings,
  DateFormatOption,
  SupplierSettings,
  ThemeOption,
} from "@/types/settings";

export type RestoreMode = "include_in_balance" | "reference_only";

interface LedgerContextValue {
  verifiedRecords: readonly TransactionRecordInput[];
  stagedRecords: readonly TransactionRecordInput[];
  verifiedLedger: {
    transactionsNewestFirst: LedgerTransaction[];
    summary: LedgerSummary;
  };
  stagedLedger: {
    transactionsNewestFirst: LedgerTransaction[];
    summary: LedgerSummary;
  };
  activeRecords: TransactionRecordInput[];
  deletedRecords: TransactionRecordInput[];
  referenceOnlyRecords: TransactionRecordInput[];
  recalculationPending: boolean;
  pendingFromDate: string | null;
  pendingEditedIdSet: Set<string>;
  pendingAffectedIds: Set<string>;
  auditEventsNewestFirst: AuditEvent[];
  settings: AppSettings;
  updateDateFormat: (dateFormat: DateFormatOption) => void;
  updateTheme: (theme: ThemeOption) => void;
  updateSupplierAndBusiness: (
    supplier: SupplierSettings,
    business: BusinessSettings
  ) => void;
  addTransaction: (entry: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments?: InvoiceAttachment[];
  }) => void;
  updateTransaction: (
    id: string,
    payload: {
      date: string;
      description: string;
      invoiceReference?: string;
      billedPaise: number;
      paidPaise: number;
      attachments?: InvoiceAttachment[];
      requiresRecalculation: boolean;
    }
  ) => "pending" | "verified" | "metadata_while_pending";
  softDeleteTransaction: (
    id: string,
    lastVerifiedResultingPaise?: number | null
  ) => void;
  restoreTransaction: (
    id: string,
    mode: RestoreMode
  ) => "included_verified" | "included_pending" | "reference_only" | "blocked";
  confirmRecalculation: () => void;
  discardPendingChanges: () => void;
  isSyncing: boolean;
  syncError: string | null;
  clearSyncError: () => void;
  replaceBootstrapState: (next: LedgerBootstrapState) => void;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export function LedgerProvider({
  children,
  initialState,
}: {
  children: ReactNode;
  initialState?: LedgerBootstrapState;
}) {
  const persistToServer = Boolean(initialState);
  const [verifiedRecords, setVerifiedRecords] = useState<
    TransactionRecordInput[]
  >(() => initialState?.verifiedRecords ?? [...MOCK_TRANSACTIONS]);
  const [stagedRecords, setStagedRecords] = useState<TransactionRecordInput[]>(
    () => initialState?.stagedRecords ?? [...MOCK_TRANSACTIONS]
  );
  const [recalculationPending, setRecalculationPending] = useState(
    () => initialState?.recalculationPending ?? false
  );
  const [pendingFromDate, setPendingFromDate] = useState<string | null>(
    () => initialState?.pendingFromDate ?? null
  );
  const [pendingEditedIds, setPendingEditedIds] = useState<string[]>(
    () => initialState?.pendingEditedIds ?? []
  );
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>(
    () => initialState?.auditEvents ?? [...MOCK_AUDIT_EVENTS]
  );
  const [settings, setSettings] = useState<AppSettings>(
    () => initialState?.settings ?? DEFAULT_APP_SETTINGS
  );
  const trackedObjectUrlsRef = useRef<Set<string>>(new Set());
  const confirmedStateRef = useRef<LedgerBootstrapState | null>(
    initialState ?? null
  );
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const inFlightCountRef = useRef(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  function clearSyncError() {
    setSyncError(null);
  }

  function replaceBootstrapState(next: LedgerBootstrapState) {
    confirmedStateRef.current = next;
    applyBootstrapState(next);
    setSyncError(null);
  }

  function applyBootstrapState(next: LedgerBootstrapState) {
    setVerifiedRecords(next.verifiedRecords);
    setStagedRecords(next.stagedRecords);
    setRecalculationPending(next.recalculationPending);
    setPendingFromDate(next.pendingFromDate);
    setPendingEditedIds(next.pendingEditedIds);
    setAuditEvents(next.auditEvents);
    setSettings(next.settings);
  }

  function enqueuePersistence(
    url: string,
    method: "POST" | "PATCH",
    body: Record<string, unknown>
  ) {
    if (!persistToServer || typeof fetch !== "function") return;

    inFlightCountRef.current += 1;
    setIsSyncing(true);
    setSyncError(null);

    const run = async () => {
      try {
        const res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json().catch(() => null)) as {
          state?: LedgerBootstrapState;
          error?: string;
        } | null;

        if (!res.ok || !data?.state) {
          throw new Error(
            data?.error ?? `Database request failed (HTTP ${res.status}).`
          );
        }

        confirmedStateRef.current = data.state;
        applyBootstrapState(data.state);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Database synchronization failed. Reverted to confirmed state.";

        let reconciled = false;
        try {
          const refreshRes = await fetch("/api/ledger", { method: "GET" });
          if (refreshRes.ok) {
            const freshState =
              (await refreshRes.json()) as LedgerBootstrapState;
            confirmedStateRef.current = freshState;
            applyBootstrapState(freshState);
            reconciled = true;
          }
        } catch {
          // Fall back to last confirmed snapshot below
        }

        if (!reconciled && confirmedStateRef.current) {
          applyBootstrapState(confirmedStateRef.current);
        }
        setSyncError(message);
      } finally {
        inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
        if (inFlightCountRef.current === 0) {
          setIsSyncing(false);
        }
      }
    };

    mutationQueueRef.current = mutationQueueRef.current.then(run, run);
  }

  function syncLedgerMutation(payload: Record<string, unknown>) {
    enqueuePersistence("/api/ledger", "POST", payload);
  }

  function syncSettingsMutation(patch: Record<string, unknown>) {
    enqueuePersistence("/api/settings", "PATCH", patch);
  }

  useEffect(() => {
    const urls = trackedObjectUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle(
      "dark",
      settings.appearance.theme === "dark"
    );
  }, [settings.appearance.theme]);

  const verifiedLedger = useMemo(
    () => recalculateLedger(verifiedRecords),
    [verifiedRecords]
  );

  const stagedLedger = useMemo(
    () => recalculateLedger(stagedRecords),
    [stagedRecords]
  );

  const activeRecords = useMemo(
    () =>
      stagedRecords.filter(
        (rec) => !rec.deletedAt && rec.inclusionStatus !== "excluded_reference"
      ),
    [stagedRecords]
  );

  const deletedRecords = useMemo(
    () =>
      stagedRecords
        .filter((rec) => Boolean(rec.deletedAt))
        .sort((a, b) =>
          (b.deletedAt ?? "").localeCompare(a.deletedAt ?? "")
        ),
    [stagedRecords]
  );

  const referenceOnlyRecords = useMemo(
    () =>
      stagedRecords
        .filter(
          (rec) =>
            !rec.deletedAt && rec.inclusionStatus === "excluded_reference"
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [stagedRecords]
  );

  const pendingEditedIdSet = useMemo(
    () => new Set(pendingEditedIds),
    [pendingEditedIds]
  );

  const pendingAffectedIds = useMemo(() => {
    if (!recalculationPending || !pendingFromDate) {
      return new Set<string>();
    }
    return new Set(
      stagedLedger.transactionsNewestFirst
        .filter((tx) => tx.date >= pendingFromDate)
        .map((tx) => tx.id)
    );
  }, [
    recalculationPending,
    pendingFromDate,
    stagedLedger.transactionsNewestFirst,
  ]);

  const auditEventsNewestFirst = useMemo(
    () => sortAuditEventsNewestFirst(auditEvents),
    [auditEvents]
  );

  function appendAuditEvents(newEvents: Omit<AuditEvent, "id" | "sequence">[]) {
    setAuditEvents((prev) => {
      let nextSeq =
        prev.reduce((max, item) => Math.max(max, item.sequence), 0) + 1;

      const created = newEvents.map((ev) => {
        const seq = nextSeq++;
        return {
          ...ev,
          id: `audit-${seq}`,
          sequence: seq,
        };
      });

      return [...prev, ...created];
    });
  }

  function addTransaction(entry: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments?: InvoiceAttachment[];
  }) {
    if (recalculationPending) return;
    if (persistToServer && inFlightCountRef.current > 0) return;

    const now = new Date().toISOString();
    const nextSequence =
      stagedRecords.reduce((max, item) => Math.max(max, item.sequence), 0) + 1;

    const txId = `local-tx-${nextSequence}`;
    const normalizedAttachments = (entry.attachments ?? []).map((att) => {
      trackedObjectUrlsRef.current.add(att.previewUrl);
      return { ...att, transactionId: txId };
    });

    const newRecord: TransactionRecordInput = {
      id: txId,
      sequence: nextSequence,
      date: entry.date,
      createdAt: now,
      description: entry.description,
      invoiceReference: entry.invoiceReference,
      billedPaise: entry.billedPaise,
      paidPaise: entry.paidPaise,
      attachments: normalizedAttachments,
      inclusionStatus: "included",
      isMock: false,
    };

    const nextRecords = [...stagedRecords, newRecord];
    setStagedRecords(nextRecords);
    setVerifiedRecords(nextRecords);

    const parts: string[] = [];
    if (entry.billedPaise > 0) parts.push(`Billed ${formatINR(entry.billedPaise)}`);
    if (entry.paidPaise > 0) parts.push(`Paid ${formatINR(entry.paidPaise)}`);

    const eventsToAppend: Omit<AuditEvent, "id" | "sequence">[] = [
      {
        transactionId: newRecord.id,
        eventType: "transaction_created",
        timestamp: now,
        transactionDescription: newRecord.description,
        invoiceReference: newRecord.invoiceReference,
        changes: [],
        summaryNote: parts.join(" • "),
        isSample: false,
      },
      ...normalizedAttachments.map((att) => ({
        transactionId: newRecord.id,
        eventType: "invoice_attachment_added" as const,
        timestamp: now,
        transactionDescription: newRecord.description,
        invoiceReference: newRecord.invoiceReference,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Attached invoice image "${att.filename}".`,
        isSample: false,
      })),
    ];

    appendAuditEvents(eventsToAppend);
    syncLedgerMutation({ action: "add", entry });
  }

  function updateTransaction(
    id: string,
    payload: {
      date: string;
      description: string;
      invoiceReference?: string;
      billedPaise: number;
      paidPaise: number;
      attachments?: InvoiceAttachment[];
      requiresRecalculation: boolean;
    }
  ): "pending" | "verified" | "metadata_while_pending" {
    if (persistToServer && inFlightCountRef.current > 0) return "verified";
    const existing = stagedRecords.find((rec) => rec.id === id);
    if (!existing) return "verified";

    const changes = buildTransactionFieldChanges(existing, payload);
    const now = new Date().toISOString();

    const prevAttachments = existing.attachments ?? [];
    const nextAttachments = (payload.attachments ?? prevAttachments).map(
      (att) => {
        trackedObjectUrlsRef.current.add(att.previewUrl);
        return { ...att, transactionId: id };
      }
    );

    const prevAttIds = new Set(prevAttachments.map((a) => a.id));
    const nextAttIds = new Set(nextAttachments.map((a) => a.id));
    const addedAttachments = nextAttachments.filter(
      (a) => !prevAttIds.has(a.id)
    );
    const removedAttachments = prevAttachments.filter(
      (a) => !nextAttIds.has(a.id)
    );

    const updatedStaged = stagedRecords.map((rec) =>
      rec.id === id
        ? {
            ...rec,
            date: payload.date,
            description: payload.description,
            invoiceReference: payload.invoiceReference,
            billedPaise: payload.billedPaise,
            paidPaise: payload.paidPaise,
            attachments: nextAttachments,
          }
        : rec
    );

    const eventsToAppend: Omit<AuditEvent, "id" | "sequence">[] = [];

    if (changes.length > 0) {
      eventsToAppend.push({
        transactionId: id,
        eventType: "transaction_updated",
        timestamp: now,
        transactionDescription: payload.description,
        invoiceReference: payload.invoiceReference,
        changes,
        isSample: false,
      });
    }

    for (const att of addedAttachments) {
      eventsToAppend.push({
        transactionId: id,
        eventType: "invoice_attachment_added",
        timestamp: now,
        transactionDescription: payload.description,
        invoiceReference: payload.invoiceReference,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Attached invoice image "${att.filename}".`,
        isSample: false,
      });
    }

    for (const att of removedAttachments) {
      eventsToAppend.push({
        transactionId: id,
        eventType: "invoice_attachment_removed",
        timestamp: now,
        transactionDescription: payload.description,
        invoiceReference: payload.invoiceReference,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Removed invoice image "${att.filename}".`,
        isSample: false,
      });
    }

    if (eventsToAppend.length > 0) {
      appendAuditEvents(eventsToAppend);
    }

    if (recalculationPending) {
      setStagedRecords(updatedStaged);
      syncLedgerMutation({ action: "update", id, payload });
      return "metadata_while_pending";
    }

    if (payload.requiresRecalculation) {
      const earliestAffectedDate =
        existing.date < payload.date ? existing.date : payload.date;

      setStagedRecords(updatedStaged);
      setPendingFromDate((prev) =>
        prev && prev < earliestAffectedDate ? prev : earliestAffectedDate
      );
      setPendingEditedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      setRecalculationPending(true);
      syncLedgerMutation({ action: "update", id, payload });
      return "pending";
    }

    setStagedRecords(updatedStaged);
    setVerifiedRecords(updatedStaged);
    syncLedgerMutation({ action: "update", id, payload });
    return "verified";
  }

  function softDeleteTransaction(
    id: string,
    lastVerifiedResultingPaise?: number | null
  ) {
    if (recalculationPending) return;
    if (persistToServer && inFlightCountRef.current > 0) return;
    const existing = stagedRecords.find((rec) => rec.id === id);
    if (!existing) return;

    const deletedAt = new Date().toISOString();
    const nextRecords = stagedRecords.map((rec) =>
      rec.id === id
        ? {
            ...rec,
            deletedAt,
            lastVerifiedResultingPaise:
              lastVerifiedResultingPaise ??
              rec.lastVerifiedResultingPaise ??
              null,
          }
        : rec
    );

    setStagedRecords(nextRecords);
    setVerifiedRecords(nextRecords);

    appendAuditEvents([
      {
        transactionId: id,
        eventType: "transaction_deleted",
        timestamp: deletedAt,
        transactionDescription: existing.description,
        invoiceReference: existing.invoiceReference,
        changes: [],
        summaryNote: "Soft-deleted and moved to Recycle Bin.",
        isSample: false,
      },
    ]);
    syncLedgerMutation({
      action: "softDelete",
      id,
      lastVerifiedResultingPaise,
    });
  }

  function restoreTransaction(
    id: string,
    mode: RestoreMode
  ): "included_verified" | "included_pending" | "reference_only" | "blocked" {
    if (persistToServer && inFlightCountRef.current > 0) return "blocked";
    const existing = stagedRecords.find((rec) => rec.id === id);
    if (!existing || !existing.deletedAt) return "blocked";

    if (mode === "include_in_balance" && recalculationPending) {
      return "blocked";
    }

    const now = new Date().toISOString();

    if (mode === "reference_only") {
      const nextRecords = stagedRecords.map((rec) =>
        rec.id === id
          ? {
              ...rec,
              deletedAt: null,
              inclusionStatus: "excluded_reference" as const,
              restoredAt: now,
            }
          : rec
      );

      setStagedRecords(nextRecords);
      setVerifiedRecords(nextRecords);

      appendAuditEvents([
        {
          transactionId: id,
          eventType: "transaction_restored",
          timestamp: now,
          transactionDescription: existing.description,
          invoiceReference: existing.invoiceReference,
          changes: [],
          summaryNote: "Restored from Recycle Bin.",
          isSample: false,
        },
        {
          transactionId: id,
          eventType: "transaction_restored_reference_only",
          timestamp: now,
          transactionDescription: existing.description,
          invoiceReference: existing.invoiceReference,
          changes: [],
          summaryNote:
            "Marked Excluded from Balance — active financial totals unchanged.",
          isSample: false,
        },
      ]);

      syncLedgerMutation({ action: "restore", id, mode });
      return "reference_only";
    }

    // Option A: Restore and Include in Balance
    const restoredCandidate: TransactionRecordInput = {
      ...existing,
      deletedAt: null,
      inclusionStatus: "included",
      restoredAt: now,
    };

    const requiresRecalculation = doesRestoringAffectSubsequentBalances(
      activeRecords,
      restoredCandidate
    );

    const nextRecords = stagedRecords.map((rec) =>
      rec.id === id ? restoredCandidate : rec
    );

    appendAuditEvents([
      {
        transactionId: id,
        eventType: "transaction_restored",
        timestamp: now,
        transactionDescription: existing.description,
        invoiceReference: existing.invoiceReference,
        changes: [],
        summaryNote: "Restored from Recycle Bin.",
        isSample: false,
      },
      {
        transactionId: id,
        eventType: "transaction_included_in_balance",
        timestamp: now,
        transactionDescription: existing.description,
        invoiceReference: existing.invoiceReference,
        changes: [],
        summaryNote: requiresRecalculation
          ? "Included in balance — historical recalculation pending."
          : "Included in active financial balance.",
        isSample: false,
      },
    ]);

    if (requiresRecalculation) {
      setStagedRecords(nextRecords);
      setPendingFromDate((prev) =>
        prev && prev < restoredCandidate.date ? prev : restoredCandidate.date
      );
      setPendingEditedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      setRecalculationPending(true);
      syncLedgerMutation({ action: "restore", id, mode });
      return "included_pending";
    }

    setStagedRecords(nextRecords);
    setVerifiedRecords(nextRecords);
    syncLedgerMutation({ action: "restore", id, mode });
    return "included_verified";
  }

  function confirmRecalculation() {
    if (persistToServer && inFlightCountRef.current > 0) return;
    const now = new Date().toISOString();
    const sortedVerified = [...stagedRecords].sort((a, b) =>
      compareTransactionsChronological(a, b)
    );
    const nextLedger = recalculateLedger(sortedVerified);

    setStagedRecords(sortedVerified);
    setVerifiedRecords(sortedVerified);
    setRecalculationPending(false);
    setPendingFromDate(null);
    setPendingEditedIds([]);

    appendAuditEvents([
      {
        transactionId: pendingEditedIds[0] ?? "ledger",
        eventType: "balance_recalculation_completed",
        timestamp: now,
        transactionDescription: "Ledger chronological balance recalculation",
        changes: [],
        summaryNote: `Verified Supplier Credit Balance: ${formatINR(nextLedger.summary.outstandingPayablePaise)}`,
        isSample: false,
      },
    ]);
    syncLedgerMutation({ action: "confirmRecalculation" });
  }

  function discardPendingChanges() {
    if (persistToServer && inFlightCountRef.current > 0) return;
    setStagedRecords([...verifiedRecords]);
    setRecalculationPending(false);
    setPendingFromDate(null);
    setPendingEditedIds([]);
    syncLedgerMutation({ action: "discardPending" });
  }

  function updateDateFormat(dateFormat: DateFormatOption) {
    setSettings((prev) => ({
      ...prev,
      general: {
        ...prev.general,
        dateFormat,
      },
    }));
    syncSettingsMutation({ dateFormat });
  }

  function updateTheme(theme: ThemeOption) {
    setSettings((prev) => ({
      ...prev,
      appearance: {
        ...prev.appearance,
        theme,
      },
    }));
    syncSettingsMutation({ theme });
  }

  function updateSupplierAndBusiness(
    supplier: SupplierSettings,
    business: BusinessSettings
  ) {
    setSettings((prev) => ({
      ...prev,
      supplier,
      business,
    }));
    syncSettingsMutation({ supplier, business });
  }

  return (
    <LedgerContext.Provider
      value={{
        verifiedRecords,
        stagedRecords,
        verifiedLedger,
        stagedLedger,
        activeRecords,
        deletedRecords,
        referenceOnlyRecords,
        recalculationPending,
        pendingFromDate,
        pendingEditedIdSet,
        pendingAffectedIds,
        auditEventsNewestFirst,
        settings,
        updateDateFormat,
        updateTheme,
        updateSupplierAndBusiness,
        addTransaction,
        updateTransaction,
        softDeleteTransaction,
        restoreTransaction,
        confirmRecalculation,
        discardPendingChanges,
        isSyncing,
        syncError,
        clearSyncError,
        replaceBootstrapState,
      }}
    >
      {children}
    </LedgerContext.Provider>
  );
}

export function useLedger(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) {
    throw new Error("useLedger must be used within a LedgerProvider.");
  }
  return ctx;
}
