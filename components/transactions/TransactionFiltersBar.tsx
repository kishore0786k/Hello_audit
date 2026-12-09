"use client";

import { RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import type { TransactionFilters } from "@/types/ledger";

interface TransactionFiltersBarProps {
  filters: TransactionFilters;
  totalActiveCount: number;
  matchingCount: number;
  hasActiveFilters: boolean;
  onChange: (next: TransactionFilters) => void;
  onReset: () => void;
}

export function TransactionFiltersBar({
  filters,
  totalActiveCount,
  matchingCount,
  hasActiveFilters,
  onChange,
  onReset,
}: TransactionFiltersBarProps) {
  const isDateRangeInvalid =
    Boolean(filters.startDate) &&
    Boolean(filters.endDate) &&
    filters.startDate > filters.endDate;

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-12">
          <div className="md:col-span-2 xl:col-span-4">
            <FormField
              id="filter-search"
              label="Search description or invoice ref"
            >
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="filter-search"
                  type="search"
                  placeholder="Search e.g., INV-8849, NEFT, bearings..."
                  value={filters.search}
                  className="pl-9"
                  onChange={(e) =>
                    onChange({ ...filters, search: e.target.value })
                  }
                />
              </div>
            </FormField>
          </div>

          <div className="xl:col-span-2">
            <FormField
              id="filter-start-date"
              label="Start date"
              error={
                isDateRangeInvalid
                  ? "Must not be later than end date."
                  : undefined
              }
            >
              <Input
                id="filter-start-date"
                type="date"
                value={filters.startDate}
                max={filters.endDate || undefined}
                hasError={isDateRangeInvalid}
                onChange={(e) =>
                  onChange({ ...filters, startDate: e.target.value })
                }
              />
            </FormField>
          </div>

          <div className="xl:col-span-2">
            <FormField
              id="filter-end-date"
              label="End date"
              error={
                isDateRangeInvalid
                  ? "Must not be earlier than start date."
                  : undefined
              }
            >
              <Input
                id="filter-end-date"
                type="date"
                value={filters.endDate}
                min={filters.startDate || undefined}
                hasError={isDateRangeInvalid}
                onChange={(e) =>
                  onChange({ ...filters, endDate: e.target.value })
                }
              />
            </FormField>
          </div>

          <div className="xl:col-span-2">
            <FormField id="filter-type" label="Transaction type">
              <Select
                id="filter-type"
                value={filters.type}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    type: e.target.value as TransactionFilters["type"],
                  })
                }
              >
                <option value="all">All types</option>
                <option value="payment">Payment only</option>
                <option value="billing">Billing only</option>
                <option value="combined">Payment &amp; Billing</option>
              </Select>
            </FormField>
          </div>

          <div className="xl:col-span-2">
            <FormField id="filter-status" label="Status">
              <Select
                id="filter-status"
                value={filters.status}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    status: e.target.value as TransactionFilters["status"],
                  })
                }
              >
                <option value="all">All statuses</option>
                <option value="advance">Supplier Credit</option>
                <option value="settled">Settled</option>
                <option value="payable">Payable to Supplier</option>
              </Select>
            </FormField>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-700/80">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <span>
              Showing{" "}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {matchingCount}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {totalActiveCount}
              </span>{" "}
              active transactions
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
            onClick={onReset}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Clear filters
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
