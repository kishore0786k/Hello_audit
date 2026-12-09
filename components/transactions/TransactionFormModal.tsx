"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, Lock } from "lucide-react";
import { InvoiceAttachmentField } from "@/components/attachments/InvoiceAttachmentField";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  doesEditAffectSubsequentBalances,
  formatINR,
  getBalanceInterpretationText,
  getBalanceStatus,
  getBalanceStatusLabel,
  parseAmountInputToPaise,
  recalculateLedger,
  validateTransactionEntryInput,
  type TransactionValidationErrors,
} from "@/lib/finance";
import { getTodayISODate, isValidISODate } from "@/lib/formatters";
import type {
  InvoiceAttachment,
  LedgerTransaction,
  TransactionRecordInput,
} from "@/types/ledger";

interface TransactionFormModalProps {
  open: boolean;
  mode: "add" | "edit";
  initialTransaction?: LedgerTransaction | null;
  activeRecords: readonly TransactionRecordInput[];
  recalculationPending: boolean;
  onClose: () => void;
  onSave: (payload: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments: InvoiceAttachment[];
    requiresRecalculation: boolean;
  }) => void;
}

function paiseToInputString(paise: number): string {
  if (paise === 0) return "0";
  const whole = Math.trunc(paise / 100);
  const frac = paise % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, "0")}`;
}

export function TransactionFormModal({
  open,
  mode,
  initialTransaction,
  activeRecords,
  recalculationPending,
  onClose,
  onSave,
}: TransactionFormModalProps) {
  const isEdit = mode === "edit" && Boolean(initialTransaction);
  const isBalanceLocked = isEdit && recalculationPending;

  const [date, setDate] = useState<string>(
    initialTransaction?.date ?? getTodayISODate()
  );
  const [description, setDescription] = useState<string>(
    initialTransaction?.description ?? ""
  );
  const [invoiceReference, setInvoiceReference] = useState<string>(
    initialTransaction?.invoiceReference ?? ""
  );
  const [paidAmount, setPaidAmount] = useState<string>(
    initialTransaction ? paiseToInputString(initialTransaction.paidPaise) : "0"
  );
  const [billedAmount, setBilledAmount] = useState<string>(
    initialTransaction
      ? paiseToInputString(initialTransaction.billedPaise)
      : "0"
  );
  const [attachments, setAttachments] = useState<InvoiceAttachment[]>(
    initialTransaction?.attachments ?? []
  );
  const [errors, setErrors] = useState<TransactionValidationErrors>({});

  const parsedPaid = isBalanceLocked
    ? (initialTransaction?.paidPaise ?? 0)
    : parseAmountInputToPaise(paidAmount);

  const parsedBilled = isBalanceLocked
    ? (initialTransaction?.billedPaise ?? 0)
    : parseAmountInputToPaise(billedAmount);

  const hasValidPreviewAmounts = parsedPaid !== null && parsedBilled !== null;

  const isHistoricalImpact =
    isEdit &&
    !isBalanceLocked &&
    initialTransaction !== null &&
    initialTransaction !== undefined &&
    hasValidPreviewAmounts &&
    isValidISODate(date) &&
    doesEditAffectSubsequentBalances(activeRecords, initialTransaction, {
      date,
      billedPaise: parsedBilled,
      paidPaise: parsedPaid,
    });

  const previewSummary =
    hasValidPreviewAmounts && !isBalanceLocked
      ? (() => {
          const validDate = isValidISODate(date) ? date : getTodayISODate();
          const draftRecords =
            isEdit && initialTransaction
              ? activeRecords.map((rec) =>
                  rec.id === initialTransaction.id
                    ? {
                        ...rec,
                        date: validDate,
                        description: description.trim() || rec.description,
                        invoiceReference:
                          invoiceReference.trim() || undefined,
                        billedPaise: parsedBilled,
                        paidPaise: parsedPaid,
                      }
                    : rec
                )
              : [
                  ...activeRecords,
                  {
                    id: "preview-new-tx",
                    sequence: Number.MAX_SAFE_INTEGER,
                    date: validDate,
                    createdAt: new Date().toISOString(),
                    description: description.trim() || "New entry",
                    billedPaise: parsedBilled,
                    paidPaise: parsedPaid,
                  },
                ];

          return recalculateLedger(draftRecords).summary;
        })()
      : null;

  function handleAmountBlur(
    value: string,
    setter: (next: string) => void
  ): void {
    if (value.trim() === "") {
      setter("0");
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const {
      errors: nextErrors,
      paidPaise: finalPaidPaise,
      billedPaise: finalBilledPaise,
      trimmedDescription,
    } = validateTransactionEntryInput({
      date,
      description,
      paidAmountRaw: paidAmount,
      billedAmountRaw: billedAmount,
      balanceLocked: isBalanceLocked,
      lockedPaidPaise: initialTransaction?.paidPaise,
      lockedBilledPaise: initialTransaction?.billedPaise,
    });

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const finalDate =
      isEdit && isBalanceLocked && initialTransaction
        ? initialTransaction.date
        : date;

    const requiresRecalculation =
      isEdit &&
      !isBalanceLocked &&
      Boolean(initialTransaction) &&
      doesEditAffectSubsequentBalances(activeRecords, initialTransaction!, {
        date: finalDate,
        billedPaise: finalBilledPaise ?? 0,
        paidPaise: finalPaidPaise ?? 0,
      });

    onSave({
      date: finalDate,
      description: trimmedDescription,
      invoiceReference: invoiceReference.trim() || undefined,
      billedPaise: finalBilledPaise ?? 0,
      paidPaise: finalPaidPaise ?? 0,
      attachments,
      requiresRecalculation,
    });
  }

  const initialAttIds = (initialTransaction?.attachments ?? [])
    .map((a) => a.id)
    .join(",");
  const currentAttIds = attachments.map((a) => a.id).join(",");

  const hasEditChanges =
    !isEdit ||
    !initialTransaction ||
    date !== initialTransaction.date ||
    description.trim() !== initialTransaction.description ||
    (invoiceReference.trim() || "") !==
      (initialTransaction.invoiceReference ?? "") ||
    (parsedPaid ?? initialTransaction.paidPaise) !==
      initialTransaction.paidPaise ||
    (parsedBilled ?? initialTransaction.billedPaise) !==
      initialTransaction.billedPaise ||
    currentAttIds !== initialAttIds;

  const netChangePaise =
    hasValidPreviewAmounts ? parsedPaid - parsedBilled : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit Transaction" : "Add Transaction"}
      description={
        isEdit
          ? "Update transaction details. Calculated supplier credit balance cannot be edited directly."
          : "Add a payment, billing, or combined entry to the active register."
      }
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {isBalanceLocked ? (
          <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
            <Lock
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Balance recalculation is currently pending
              </p>
              <p className="mt-0.5 text-amber-800 dark:text-amber-200/90">
                Only description and invoice reference edits are permitted until
                pending balances are recalculated and confirmed.
              </p>
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <FormField
            id="modal-tx-date"
            label="Transaction date"
            required
            hint={isBalanceLocked ? "Locked while pending" : undefined}
            error={errors.date}
          >
            <Input
              id="modal-tx-date"
              type="date"
              value={date}
              disabled={isBalanceLocked}
              hasError={Boolean(errors.date)}
              onChange={(e) => {
                setDate(e.target.value);
                if (errors.date) {
                  setErrors((prev) => ({ ...prev, date: undefined }));
                }
              }}
            />
          </FormField>

          <FormField
            id="modal-tx-invoice"
            label="Invoice reference(s)"
            hint="Optional"
          >
            <Input
              id="modal-tx-invoice"
              type="text"
              placeholder="e.g., INV-8904, INV-8905"
              value={invoiceReference}
              onChange={(e) => setInvoiceReference(e.target.value)}
            />
          </FormField>
        </div>

        <FormField
          id="modal-tx-description"
          label="Description"
          hint="Optional"
          error={errors.description}
        >
          <Input
            id="modal-tx-description"
            type="text"
            placeholder="e.g., NEFT settlement or spare parts invoice"
            value={description}
            hasError={Boolean(errors.description)}
            onChange={(e) => {
              setDescription(e.target.value);
              if (errors.description) {
                setErrors((prev) => ({ ...prev, description: undefined }));
              }
            }}
          />
        </FormField>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <FormField
            id="modal-tx-paid"
            label="Paid amount"
            hint={isBalanceLocked ? "Locked while pending" : "INR"}
            error={errors.paidAmount}
          >
            <Input
              id="modal-tx-paid"
              type="text"
              inputMode="decimal"
              prefixText="₹"
              value={paidAmount}
              disabled={isBalanceLocked}
              hasError={Boolean(errors.paidAmount)}
              className="tabular-nums"
              onFocus={(e) => {
                if (e.currentTarget.value === "0") e.currentTarget.select();
              }}
              onBlur={() => handleAmountBlur(paidAmount, setPaidAmount)}
              onChange={(e) => {
                setPaidAmount(e.target.value);
                if (errors.paidAmount || errors.amountPair) {
                  setErrors((prev) => ({
                    ...prev,
                    paidAmount: undefined,
                    amountPair: undefined,
                  }));
                }
              }}
            />
          </FormField>

          <FormField
            id="modal-tx-billed"
            label="Billed amount"
            hint={isBalanceLocked ? "Locked while pending" : "INR"}
            error={errors.billedAmount}
          >
            <Input
              id="modal-tx-billed"
              type="text"
              inputMode="decimal"
              prefixText="₹"
              value={billedAmount}
              disabled={isBalanceLocked}
              hasError={Boolean(errors.billedAmount)}
              className="tabular-nums"
              onFocus={(e) => {
                if (e.currentTarget.value === "0") e.currentTarget.select();
              }}
              onBlur={() => handleAmountBlur(billedAmount, setBilledAmount)}
              onChange={(e) => {
                setBilledAmount(e.target.value);
                if (errors.billedAmount || errors.amountPair) {
                  setErrors((prev) => ({
                    ...prev,
                    billedAmount: undefined,
                    amountPair: undefined,
                  }));
                }
              }}
            />
          </FormField>
        </div>

        {errors.amountPair ? (
          <p
            role="alert"
            className="text-xs font-medium text-red-600 dark:text-red-400"
          >
            {errors.amountPair}
          </p>
        ) : null}

        {/* Supplier Invoice Attachments */}
        <InvoiceAttachmentField
          attachments={attachments}
          transactionId={initialTransaction?.id ?? "pending"}
          transactionDescription={description.trim() || "Transaction"}
          invoiceReference={invoiceReference.trim() || undefined}
          onChange={setAttachments}
        />

        {/* Live Calculated Preview (Read-only) */}
        {!isBalanceLocked ? (
          <div
            aria-live="polite"
            className="rounded-md border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-900/60"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                <Lock
                  className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                />
                {isEdit
                  ? "Projected Supplier Credit Balance"
                  : "Live Supplier Credit Balance Preview"}
              </span>
              {previewSummary ? (
                <StatusBadge
                  tone={getBalanceStatus(previewSummary.outstandingPayablePaise)}
                >
                  {getBalanceStatusLabel(
                    getBalanceStatus(previewSummary.outstandingPayablePaise)
                  )}
                </StatusBadge>
              ) : null}
            </div>

            {previewSummary && netChangePaise !== null ? (
              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                  {formatINR(previewSummary.outstandingPayablePaise)}
                </p>
                <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  Entry net:{" "}
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {netChangePaise > 0
                      ? `+${formatINR(netChangePaise)}`
                      : formatINR(netChangePaise)}
                  </span>
                </p>
              </div>
            ) : (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                Enter valid numeric amounts to preview balance.
              </p>
            )}

            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {previewSummary
                ? `${getBalanceInterpretationText(previewSummary.outstandingPayablePaise)}. `
                : ""}
              Read-only calculation — manual editing disabled.
            </p>
          </div>
        ) : null}

        {/* Historical Recalculation Warning */}
        {isHistoricalImpact ? (
          <div className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Historical balance recalculation required
              </p>
              <p className="mt-0.5 leading-relaxed text-amber-800 dark:text-amber-200/90">
                Changing the date or monetary amount of this entry affects
                subsequent ledger rows. Saving will place the ledger into{" "}
                <span className="font-semibold">Balance Pending</span> until you
                confirm recalculation.
              </p>
            </div>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-700">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isEdit && !hasEditChanges}>
            {isEdit
              ? isHistoricalImpact
                ? "Save & Mark Balance Pending"
                : "Save Changes"
              : "Add Transaction"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
