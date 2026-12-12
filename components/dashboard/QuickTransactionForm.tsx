"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CheckCircle2, Lock } from "lucide-react";
import { InvoiceAttachmentField } from "@/components/attachments/InvoiceAttachmentField";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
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
  TransactionRecordInput,
} from "@/types/ledger";

type QuickEntryKind = "payment" | "billing" | "combined";

const ENTRY_TYPES: {
  value: QuickEntryKind;
  label: string;
  description: string;
  icon: typeof ArrowDownLeft;
}[] = [
  { value: "payment", label: "Payment", description: "Paid to supplier", icon: ArrowDownLeft },
  { value: "billing", label: "Supplier bill", description: "Invoice received", icon: ArrowUpRight },
  { value: "combined", label: "Combined Entry", description: "Payment and bill", icon: ArrowLeftRight },
];

interface QuickTransactionFormProps {
  existingTransactions: readonly TransactionRecordInput[];
  onAddTransaction: (entry: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments?: InvoiceAttachment[];
  }) => void;
}

export function QuickTransactionForm({
  existingTransactions,
  onAddTransaction,
}: QuickTransactionFormProps) {
  const [date, setDate] = useState<string>(() => getTodayISODate());
  const [description, setDescription] = useState("");
  const [invoiceReference, setInvoiceReference] = useState("");
  const [paidAmount, setPaidAmount] = useState("0");
  const [billedAmount, setBilledAmount] = useState("0");
  const [entryKind, setEntryKind] = useState<QuickEntryKind>("combined");
  const [attachments, setAttachments] = useState<InvoiceAttachment[]>([]);
  const [errors, setErrors] = useState<TransactionValidationErrors>({});
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitGuardRef = useRef(false);
  const submitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
    },
    []
  );

  const effectivePaidAmount = entryKind === "billing" ? "0" : paidAmount;
  const effectiveBilledAmount = entryKind === "payment" ? "0" : billedAmount;
  const parsedPaid = parseAmountInputToPaise(effectivePaidAmount);
  const parsedBilled = parseAmountInputToPaise(effectiveBilledAmount);

  const hasValidPreviewAmounts = parsedPaid !== null && parsedBilled !== null;

  const previewSummary = hasValidPreviewAmounts
    ? recalculateLedger([
        ...existingTransactions,
        {
          id: "preview-draft",
          sequence: Number.MAX_SAFE_INTEGER,
          date: isValidISODate(date) ? date : getTodayISODate(),
          description: description.trim(),
          billedPaise: parsedBilled,
          paidPaise: parsedPaid,
        },
      ]).summary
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
    if (submitGuardRef.current) return;
    setConfirmation(null);

    const {
      errors: nextErrors,
      paidPaise,
      billedPaise,
      trimmedDescription,
    } = validateTransactionEntryInput({
      date,
      description,
      paidAmountRaw: effectivePaidAmount,
      billedAmountRaw: effectiveBilledAmount,
    });

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    submitGuardRef.current = true;
    setIsSubmitting(true);
    onAddTransaction({
      date,
      description: trimmedDescription,
      invoiceReference: invoiceReference.trim() || undefined,
      billedPaise: billedPaise ?? 0,
      paidPaise: paidPaise ?? 0,
      attachments,
    });

    setDescription("");
    setInvoiceReference("");
    setPaidAmount("0");
    setBilledAmount("0");
    setAttachments([]);
    setErrors({});
    setConfirmation("Transaction added. Running balances updated.");
    submitTimerRef.current = setTimeout(() => {
      submitGuardRef.current = false;
      setIsSubmitting(false);
      submitTimerRef.current = null;
    }, 700);
  }

  const netChangePaise =
    hasValidPreviewAmounts ? parsedPaid - parsedBilled : null;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Quick transaction entry</CardTitle>
          <CardDescription>
            Record a supplier payment or bill. The balance preview uses the ledger calculation.
          </CardDescription>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-subtle">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
          Live balance preview
        </span>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} noValidate>
          <fieldset className="mb-6 space-y-2.5">
            <legend className="text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">
              Transaction type
            </legend>
            <div role="group" aria-label="Transaction type" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {ENTRY_TYPES.map(({ value, label, description: typeDescription, icon: Icon }) => {
                const selected = entryKind === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setEntryKind(value);
                      setConfirmation(null);
                      setErrors({});
                    }}
                    className={`flex min-h-[58px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
                      selected
                        ? "border-primary/40 bg-sage-pale text-primary-strong ring-1 ring-primary/20 dark:text-ink"
                        : "border-token bg-surface text-ink-muted hover:bg-surface-muted"
                    }`}
                  >
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${selected ? "bg-primary text-on-brand" : "bg-surface-muted text-ink-subtle"}`}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold">{label}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-subtle">{typeDescription}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Workspace: Transaction Details + Invoice Information */}
            <div className="space-y-5 lg:col-span-7">
              {/* Group 1: Transaction Details */}
              <fieldset className="space-y-3.5">
                <legend className="text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">
                  Transaction details
                </legend>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <FormField
                      id="tx-date"
                      label="Date"
                      required
                      error={errors.date}
                    >
                      <Input
                        id="tx-date"
                        type="date"
                        value={date}
                        hasError={Boolean(errors.date)}
                        onChange={(e) => {
                          setDate(e.target.value);
                          if (errors.date) {
                            setErrors((prev) => ({
                              ...prev,
                              date: undefined,
                            }));
                          }
                        }}
                      />
                    </FormField>
                  </div>

                  <div className="sm:col-span-8">
                    <FormField
                      id="tx-description"
                      label="Description"
                      hint="Optional"
                      error={errors.description}
                    >
                      <Input
                        id="tx-description"
                        type="text"
                        placeholder="e.g., NEFT settlement or hardware batch invoice"
                        value={description}
                        hasError={Boolean(errors.description)}
                        onChange={(e) => {
                          setDescription(e.target.value);
                          if (errors.description) {
                            setErrors((prev) => ({
                              ...prev,
                              description: undefined,
                            }));
                          }
                        }}
                      />
                    </FormField>
                  </div>
                </div>
              </fieldset>

              {/* Group 2: Invoice Information */}
              <fieldset className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-700/80">
                <legend className="text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">
                  Invoice information
                </legend>

                <FormField
                  id="tx-invoice"
                  label="Invoice reference(s)"
                  hint="Optional"
                >
                  <Input
                    id="tx-invoice"
                    type="text"
                    placeholder="e.g., INV-8904, INV-8905"
                    value={invoiceReference}
                    onChange={(e) => setInvoiceReference(e.target.value)}
                  />
                </FormField>

                <InvoiceAttachmentField
                  attachments={attachments}
                  transactionDescription={description.trim() || "New entry"}
                  invoiceReference={invoiceReference.trim() || undefined}
                  onChange={setAttachments}
                />
              </fieldset>
            </div>

            {/* Right Workspace: Financial Details + Live Preview + Submit */}
            <div className="flex flex-col justify-between space-y-4 rounded-2xl border border-token bg-surface-muted/70 p-4 sm:p-5 lg:col-span-5">
              <fieldset className="space-y-3.5">
                <legend className="text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">
                  Amounts in INR
                </legend>

                <div className={`grid grid-cols-1 gap-3.5 ${entryKind === "combined" ? "sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2" : ""}`}>
                  {entryKind !== "billing" ? <FormField
                    id="tx-paid"
                    label="Paid to supplier"
                    hint="Payment"
                    error={errors.paidAmount}
                  >
                    <Input
                      id="tx-paid"
                      type="text"
                      inputMode="decimal"
                      prefixText="₹"
                      value={paidAmount}
                      hasError={Boolean(errors.paidAmount)}
                      className="h-11 text-base font-semibold tabular-nums"
                      onFocus={(e) => {
                        if (e.currentTarget.value === "0") {
                          e.currentTarget.select();
                        }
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
                  </FormField> : null}

                  {entryKind !== "payment" ? <FormField
                    id="tx-billed"
                    label="Supplier bill"
                    hint="Invoice amount"
                    error={errors.billedAmount}
                  >
                    <Input
                      id="tx-billed"
                      type="text"
                      inputMode="decimal"
                      prefixText="₹"
                      value={billedAmount}
                      hasError={Boolean(errors.billedAmount)}
                      className="h-11 text-base font-semibold tabular-nums"
                      onFocus={(e) => {
                        if (e.currentTarget.value === "0") {
                          e.currentTarget.select();
                        }
                      }}
                      onBlur={() =>
                        handleAmountBlur(billedAmount, setBilledAmount)
                      }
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
                  </FormField> : null}
                </div>

                {errors.amountPair ? (
                  <p
                    role="alert"
                    className="text-xs font-medium text-red-600 dark:text-red-400"
                  >
                    {errors.amountPair}
                  </p>
                ) : null}
              </fieldset>

              {/* Read-only Live Calculated Supplier Credit Balance Preview */}
              <div
                aria-live="polite"
                className="rounded-xl border border-token bg-surface p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                    <Lock
                      className="h-3.5 w-3.5 text-ink-subtle"
                      aria-hidden="true"
                    />
                    Projected supplier credit balance
                  </span>
                  {previewSummary ? (
                    <StatusBadge
                      tone={getBalanceStatus(
                        previewSummary.outstandingPayablePaise
                      )}
                    >
                      {getBalanceStatusLabel(
                        getBalanceStatus(previewSummary.outstandingPayablePaise)
                      )}
                    </StatusBadge>
                  ) : null}
                </div>

                {previewSummary && netChangePaise !== null ? (
                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-2xl font-semibold tracking-tight tabular-nums text-primary">
                      {formatINR(previewSummary.outstandingPayablePaise)}
                    </p>
                    <p className="text-xs tabular-nums text-ink-subtle">
                      Net impact:{" "}
                      <span className="font-semibold text-ink-muted">
                        {netChangePaise > 0
                          ? `+${formatINR(netChangePaise)}`
                          : formatINR(netChangePaise)}
                      </span>
                    </p>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                    Enter valid numeric amounts to calculate preview.
                  </p>
                )}

                <p className="mt-1.5 text-[11px] text-ink-subtle">
                  {previewSummary
                    ? `${getBalanceInterpretationText(previewSummary.outstandingPayablePaise)}. `
                    : ""}
                  Read-only preview — manual editing disabled.
                </p>
              </div>

              {confirmation ? (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-200"
                >
                  <CheckCircle2
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{confirmation}</span>
                </div>
              ) : null}

              <Button type="submit" disabled={isSubmitting} className="h-11 w-full">
                {isSubmitting ? "Saving transaction…" : "Add Entry to Ledger"}
              </Button>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
