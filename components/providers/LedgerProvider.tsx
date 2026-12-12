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
import { recalculateLedger } from "@/lib/finance";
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

interface LedgerContextValue {
  storageMode: "cloud" | "sqlite";
  records: readonly TransactionRecordInput[];
  ledger: {
    transactionsNewestFirst: LedgerTransaction[];
    summary: LedgerSummary;
  };
  activeRecords: TransactionRecordInput[];
  deletedRecords: TransactionRecordInput[];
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
    }
  ) => void;
  softDeleteTransaction: (id: string) => void;
  restoreTransaction: (id: string) => void;
  isSyncing: boolean;
  syncError: string | null;
  clearSyncError: () => void;
  replaceBootstrapState: (next: LedgerBootstrapState) => void;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export function LedgerProvider({
  children,
  initialState,
  storageMode = "sqlite",
}: {
  children: ReactNode;
  initialState?: LedgerBootstrapState;
  storageMode?: "cloud" | "sqlite";
}) {
  const persistToServer = Boolean(initialState);
  const [records, setRecords] = useState<TransactionRecordInput[]>(
    () => initialState?.records ?? [...MOCK_TRANSACTIONS]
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

  function applyBootstrapState(next: LedgerBootstrapState) {
    setRecords(next.records);
    setAuditEvents(next.auditEvents);
    setSettings(next.settings);
  }

  function replaceBootstrapState(next: LedgerBootstrapState) {
    confirmedStateRef.current = next;
    applyBootstrapState(next);
    setSyncError(null);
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

  const ledger = useMemo(() => recalculateLedger(records), [records]);

  const activeRecords = useMemo(
    () => records.filter((rec) => !rec.deletedAt),
    [records]
  );

  const deletedRecords = useMemo(
    () =>
      records
        .filter((rec) => Boolean(rec.deletedAt))
        .sort((a, b) =>
          (b.deletedAt ?? "").localeCompare(a.deletedAt ?? "")
        ),
    [records]
  );

  const auditEventsNewestFirst = useMemo(
    () => sortAuditEventsNewestFirst(auditEvents),
    [auditEvents]
  );

  function appendAuditEvents(newEvents: Omit<AuditEvent, "id" | "sequence">[]) {
    if (newEvents.length === 0) return;
    setAuditEvents((prev) => {
      let nextSeq = prev.reduce((max, ev) => Math.max(max, ev.sequence), 0);
      const materialized: AuditEvent[] = newEvents.map((ev) => {
        nextSeq += 1;
        return {
          ...ev,
          id: `audit-${nextSeq}`,
          sequence: nextSeq,
        };
      });
      return [...materialized, ...prev];
    });
  }

  function trackAttachments(attachments?: InvoiceAttachment[]) {
    if (!attachments) return;
    for (const att of attachments) {
      if (att.previewUrl.startsWith("blob:")) {
        trackedObjectUrlsRef.current.add(att.previewUrl);
      }
    }
  }

  function updateDateFormat(dateFormat: DateFormatOption) {
    setSettings((prev) => ({
      ...prev,
      general: { ...prev.general, dateFormat },
    }));
    syncSettingsMutation({ dateFormat });
  }

  function updateTheme(theme: ThemeOption) {
    setSettings((prev) => ({
      ...prev,
      appearance: { ...prev.appearance, theme },
    }));
    syncSettingsMutation({ theme });
  }

  function updateSupplierAndBusiness(
    supplier: SupplierSettings,
    business: BusinessSettings
  ) {
    setSettings((prev) => ({
      ...prev,
      supplier: { ...supplier },
      business: { ...business },
    }));
    syncSettingsMutation({ supplier, business });
  }

  function addTransaction(entry: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments?: InvoiceAttachment[];
  }) {
    const nextSequence =
      records.reduce((max, rec) => Math.max(max, rec.sequence), 0) + 1;
    const id = `tx-${Date.now()}-${nextSequence}`;
    const nowIso = new Date().toISOString();
    const attachments = (entry.attachments ?? []).map((att) => ({
      ...att,
      transactionId: id,
    }));
    trackAttachments(attachments);

    const newRecord: TransactionRecordInput = {
      id,
      sequence: nextSequence,
      date: entry.date,
      createdAt: nowIso,
      description: entry.description.trim(),
      invoiceReference: entry.invoiceReference?.trim() || undefined,
      billedPaise: entry.billedPaise,
      paidPaise: entry.paidPaise,
      attachments,
      deletedAt: null,
    };

    setRecords((prev) => [...prev, newRecord]);

    const events: Omit<AuditEvent, "id" | "sequence">[] = [
      {
        transactionId: id,
        eventType: "transaction_created",
        timestamp: nowIso,
        transactionDescription: newRecord.description,
        invoiceReference: newRecord.invoiceReference,
        changes: [],
        summaryNote: "New transaction added to ledger.",
      },
    ];

    for (const att of attachments) {
      events.push({
        transactionId: id,
        eventType: "invoice_attachment_added",
        timestamp: nowIso,
        transactionDescription: newRecord.description,
        invoiceReference: newRecord.invoiceReference,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Attached invoice file "${att.filename}".`,
      });
    }

    appendAuditEvents(events);
    syncLedgerMutation({
      action: "add",
      entry: {
        date: entry.date,
        description: entry.description,
        invoiceReference: entry.invoiceReference,
        billedPaise: entry.billedPaise,
        paidPaise: entry.paidPaise,
        attachments,
      },
    });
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
    }
  ) {
    const existing = records.find((r) => r.id === id);
    if (!existing) return;

    const nowIso = new Date().toISOString();
    const trimmedDescription = payload.description.trim();
    const trimmedInvoiceReference =
      payload.invoiceReference?.trim() || undefined;
    const nextAttachments = payload.attachments ?? existing.attachments ?? [];
    trackAttachments(nextAttachments);

    const existingAttachmentIds = new Set(
      (existing.attachments ?? []).map((a) => a.id)
    );
    const nextAttachmentIds = new Set(nextAttachments.map((a) => a.id));

    const addedAttachments = nextAttachments.filter(
      (a) => !existingAttachmentIds.has(a.id)
    );
    const removedAttachments = (existing.attachments ?? []).filter(
      (a) => !nextAttachmentIds.has(a.id)
    );

    const changes = buildTransactionFieldChanges(existing, {
      date: payload.date,
      description: trimmedDescription,
      invoiceReference: trimmedInvoiceReference,
      billedPaise: payload.billedPaise,
      paidPaise: payload.paidPaise,
    });

    setRecords((prev) =>
      prev.map((rec) =>
        rec.id === id
          ? {
              ...rec,
              date: payload.date,
              description: trimmedDescription,
              invoiceReference: trimmedInvoiceReference,
              billedPaise: payload.billedPaise,
              paidPaise: payload.paidPaise,
              attachments: nextAttachments,
            }
          : rec
      )
    );

    const events: Omit<AuditEvent, "id" | "sequence">[] = [];
    if (changes.length > 0) {
      events.push({
        transactionId: id,
        eventType: "transaction_updated",
        timestamp: nowIso,
        transactionDescription: trimmedDescription,
        invoiceReference: trimmedInvoiceReference,
        changes,
        summaryNote: "Transaction updated and running balances recalculated.",
      });
    }

    for (const att of addedAttachments) {
      events.push({
        transactionId: id,
        eventType: "invoice_attachment_added",
        timestamp: nowIso,
        transactionDescription: trimmedDescription,
        invoiceReference: trimmedInvoiceReference,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Attached invoice file "${att.filename}".`,
      });
    }

    for (const att of removedAttachments) {
      events.push({
        transactionId: id,
        eventType: "invoice_attachment_removed",
        timestamp: nowIso,
        transactionDescription: trimmedDescription,
        invoiceReference: trimmedInvoiceReference,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Removed invoice file "${att.filename}".`,
      });
    }

    appendAuditEvents(events);
    syncLedgerMutation({
      action: "update",
      id,
      payload: {
        date: payload.date,
        description: payload.description,
        invoiceReference: payload.invoiceReference,
        billedPaise: payload.billedPaise,
        paidPaise: payload.paidPaise,
        attachments: nextAttachments,
      },
    });
  }

  function softDeleteTransaction(id: string) {
    const target = records.find((r) => r.id === id);
    if (!target || target.deletedAt) return;

    const nowIso = new Date().toISOString();
    setRecords((prev) =>
      prev.map((rec) => (rec.id === id ? { ...rec, deletedAt: nowIso } : rec))
    );

    appendAuditEvents([
      {
        transactionId: target.id,
        eventType: "transaction_deleted",
        timestamp: nowIso,
        transactionDescription: target.description,
        invoiceReference: target.invoiceReference,
        changes: [],
        summaryNote:
          "Transaction moved to Recycle Bin and excluded from active balance.",
      },
    ]);

    syncLedgerMutation({ action: "softDelete", id });
  }

  function restoreTransaction(id: string) {
    const existing = records.find((r) => r.id === id);
    if (!existing || !existing.deletedAt) return;

    const nowIso = new Date().toISOString();
    setRecords((prev) =>
      prev.map((rec) => (rec.id === id ? { ...rec, deletedAt: null } : rec))
    );

    appendAuditEvents([
      {
        transactionId: id,
        eventType: "transaction_restored",
        timestamp: nowIso,
        transactionDescription: existing.description,
        invoiceReference: existing.invoiceReference,
        changes: [],
        summaryNote:
          "Transaction restored from Recycle Bin and balances recalculated.",
      },
    ]);

    syncLedgerMutation({ action: "restore", id });
  }

  return (
    <LedgerContext.Provider
      value={{
        storageMode,
        records,
        ledger,
        activeRecords,
        deletedRecords,
        auditEventsNewestFirst,
        settings,
        updateDateFormat,
        updateTheme,
        updateSupplierAndBusiness,
        addTransaction,
        updateTransaction,
        softDeleteTransaction,
        restoreTransaction,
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
    throw new Error("useLedger must be used inside LedgerProvider.");
  }
  return ctx;
}
