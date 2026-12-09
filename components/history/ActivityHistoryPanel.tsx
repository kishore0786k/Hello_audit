"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Paperclip, RotateCcw, Search } from "lucide-react";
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
import { Select } from "@/components/ui/Select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  AUDIT_EVENT_TYPE_OPTIONS,
  filterAuditEvents,
  formatAuditTimestamp,
  getAuditEventLabel,
  getAuditEventTone,
} from "@/lib/audit";
import { formatDescription, formatInvoiceReference } from "@/lib/formatters";
import type { AuditEvent, AuditFilters } from "@/types/audit";
import type { TransactionRecordInput } from "@/types/ledger";

interface ActivityHistoryPanelProps {
  events: readonly AuditEvent[];
  transactionsById: ReadonlyMap<string, TransactionRecordInput>;
  onViewAttachments: (
    record: TransactionRecordInput,
    initialAttachmentId?: string
  ) => void;
}

const DEFAULT_AUDIT_FILTERS: AuditFilters = {
  search: "",
  eventType: "all",
  startDate: "",
  endDate: "",
};

export function ActivityHistoryPanel({
  events,
  transactionsById,
  onViewAttachments,
}: ActivityHistoryPanelProps) {
  const [filters, setFilters] = useState<AuditFilters>(DEFAULT_AUDIT_FILTERS);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const isDateRangeInvalid =
    Boolean(filters.startDate) &&
    Boolean(filters.endDate) &&
    filters.startDate > filters.endDate;

  const hasActiveFilters = Boolean(
    filters.search.trim() ||
      filters.eventType !== "all" ||
      filters.startDate ||
      filters.endDate
  );

  const filteredEvents = useMemo(
    () => filterAuditEvents(events, filters),
    [events, filters]
  );

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-12">
            <div className="md:col-span-2 xl:col-span-5">
              <FormField
                id="audit-search"
                label="Search description, invoice ref, or ID"
              >
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <Input
                    id="audit-search"
                    type="search"
                    placeholder="Search e.g., INV-8872, hydraulic, mock-tx-5..."
                    value={filters.search}
                    className="pl-9"
                    onChange={(e) =>
                      setFilters({ ...filters, search: e.target.value })
                    }
                  />
                </div>
              </FormField>
            </div>

            <div className="xl:col-span-3">
              <FormField id="audit-event-type" label="Activity type">
                <Select
                  id="audit-event-type"
                  value={filters.eventType}
                  onChange={(e) =>
                    setFilters({
                      ...filters,
                      eventType: e.target.value as AuditFilters["eventType"],
                    })
                  }
                >
                  <option value="all">All activity types</option>
                  {AUDIT_EVENT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <div className="xl:col-span-2">
              <FormField
                id="audit-start-date"
                label="Start date"
                error={
                  isDateRangeInvalid
                    ? "Must not be later than end date."
                    : undefined
                }
              >
                <Input
                  id="audit-start-date"
                  type="date"
                  value={filters.startDate}
                  max={filters.endDate || undefined}
                  hasError={isDateRangeInvalid}
                  onChange={(e) =>
                    setFilters({ ...filters, startDate: e.target.value })
                  }
                />
              </FormField>
            </div>

            <div className="xl:col-span-2">
              <FormField
                id="audit-end-date"
                label="End date"
                error={
                  isDateRangeInvalid
                    ? "Must not be earlier than start date."
                    : undefined
                }
              >
                <Input
                  id="audit-end-date"
                  type="date"
                  value={filters.endDate}
                  min={filters.startDate || undefined}
                  hasError={isDateRangeInvalid}
                  onChange={(e) =>
                    setFilters({ ...filters, endDate: e.target.value })
                  }
                />
              </FormField>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-700/80">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <span>
                Showing{" "}
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {filteredEvents.length}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {events.length}
                </span>{" "}
                activity records
              </span>
              {isDateRangeInvalid ? (
                <span className="ml-2 font-medium text-red-600 dark:text-red-400">
                  • Invalid date range
                </span>
              ) : null}
            </div>

            <Button
              variant="secondary"
              size="sm"
              disabled={!hasActiveFilters}
              onClick={() => setFilters(DEFAULT_AUDIT_FILTERS)}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Clear filters
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Activity History</CardTitle>
          <CardDescription>
            Newest activity first. Field-level diffs are recorded only for
            fields that changed.
          </CardDescription>
        </CardHeader>

        {isDateRangeInvalid ? (
          <CardContent>
            <div className="py-8 text-center">
              <p className="text-sm font-medium text-red-700 dark:text-red-400">
                Invalid date range selected
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Start date must not be later than end date.
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => setFilters(DEFAULT_AUDIT_FILTERS)}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear filters
              </Button>
            </div>
          </CardContent>
        ) : filteredEvents.length === 0 ? (
          <CardContent>
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {events.length === 0
                  ? "No activity recorded yet"
                  : "No matching activity records"}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {hasActiveFilters
                  ? "Try clearing or adjusting your search and filter criteria."
                  : "Transaction activity will appear here as entries are created, updated, deleted, or restored."}
              </p>
              {hasActiveFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={() => setFilters(DEFAULT_AUDIT_FILTERS)}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear filters
                </Button>
              ) : null}
            </div>
          </CardContent>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-700/80">
            {filteredEvents.map((event) => {
              const hasChanges = event.changes.length > 0;
              const isExpanded = Boolean(expandedIds[event.id]);
              const relatedRecord = transactionsById.get(event.transactionId);
              const relatedAttachments = relatedRecord?.attachments ?? [];

              return (
                <li key={event.id} className="px-5 py-4 sm:px-6">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone={getAuditEventTone(event.eventType)}>
                          {getAuditEventLabel(event.eventType)}
                        </StatusBadge>
                        {event.isSample ? (
                          <StatusBadge tone="neutral">Sample</StatusBadge>
                        ) : null}
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {event.transactionId}
                        </span>
                      </div>

                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {formatDescription(event.transactionDescription)}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        {event.invoiceReference ? (
                          <span>
                            Invoice Ref:{" "}
                            <span className="font-mono text-slate-700 dark:text-slate-200">
                              {formatInvoiceReference(event.invoiceReference)}
                            </span>
                          </span>
                        ) : null}
                        {event.attachmentFilename ? (
                          <span>
                            Attachment:{" "}
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {event.attachmentFilename}
                            </span>{" "}
                            {event.attachmentId ? (
                              <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                                ({event.attachmentId})
                              </span>
                            ) : null}
                          </span>
                        ) : null}
                        {event.summaryNote ? (
                          <span>{event.summaryNote}</span>
                        ) : null}
                      </div>

                      {relatedRecord && relatedAttachments.length > 0 ? (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              onViewAttachments(
                                relatedRecord,
                                event.attachmentId
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                          >
                            <Paperclip
                              className="h-3 w-3 text-slate-500 dark:text-slate-300"
                              aria-hidden="true"
                            />
                            <span>
                              View Invoice ({relatedAttachments.length})
                            </span>
                          </button>
                        </div>
                      ) : null}
                    </div>

                    <div className="shrink-0 text-xs tabular-nums text-slate-500 sm:text-right dark:text-slate-400">
                      {formatAuditTimestamp(event.timestamp)}
                    </div>
                  </div>

                  {hasChanges ? (
                    <div className="mt-3">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpanded(event.id)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                      >
                        {isExpanded ? (
                          <ChevronDown
                            className="h-3.5 w-3.5 text-slate-500 dark:text-slate-300"
                            aria-hidden="true"
                          />
                        ) : (
                          <ChevronRight
                            className="h-3.5 w-3.5 text-slate-500 dark:text-slate-300"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {isExpanded ? "Hide" : "View"} changed fields (
                          {event.changes.length})
                        </span>
                      </button>

                      {isExpanded ? (
                        <div className="mt-2.5 overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wider uppercase text-slate-500 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400">
                                <th scope="col" className="px-3 py-2">
                                  Field
                                </th>
                                <th scope="col" className="px-3 py-2">
                                  Previous Value
                                </th>
                                <th scope="col" className="px-3 py-2">
                                  New Value
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-700/80 dark:bg-slate-800">
                              {event.changes.map((change) => (
                                <tr key={change.field}>
                                  <td className="px-3 py-2 font-medium whitespace-nowrap text-slate-700 dark:text-slate-200">
                                    {change.field}
                                  </td>
                                  <td className="px-3 py-2 text-slate-500 dark:text-slate-400">
                                    {change.previousValue}
                                  </td>
                                  <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                                    {change.newValue}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
