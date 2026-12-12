import { BarChart3 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { formatINR } from "@/lib/finance";
import type { TransactionRecordInput } from "@/types/ledger";

interface MonthlyComparisonChartProps {
  transactions: readonly TransactionRecordInput[];
}

interface MonthSummary {
  key: string;
  label: string;
  billedPaise: number;
  paidPaise: number;
}

function monthKey(year: number, month: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

export function MonthlyComparisonChart({
  transactions,
}: MonthlyComparisonChartProps) {
  const latestTransactionDate = transactions.reduce<string | null>(
    (latest, transaction) =>
      !latest || transaction.date > latest ? transaction.date : latest,
    null
  );

  let months: MonthSummary[] = [];
  if (latestTransactionDate) {
    const [year, month] = latestTransactionDate.split("-").map(Number);
    const latestMonth = new Date(year, month - 1, 1);
    months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(
        latestMonth.getFullYear(),
        latestMonth.getMonth() - (5 - index),
        1
      );
      const key = monthKey(date.getFullYear(), date.getMonth());
      const monthTransactions = transactions.filter((transaction) =>
        transaction.date.startsWith(key)
      );

      return {
        key,
        label: new Intl.DateTimeFormat("en-IN", {
          month: "short",
          year: "2-digit",
        }).format(date),
        billedPaise: monthTransactions.reduce(
          (total, transaction) => total + transaction.billedPaise,
          0
        ),
        paidPaise: monthTransactions.reduce(
          (total, transaction) => total + transaction.paidPaise,
          0
        ),
      };
    });
  }

  const maximumValue = Math.max(
    1,
    ...months.flatMap((month) => [month.billedPaise, month.paidPaise])
  );

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sage-pale text-primary">
            <BarChart3 className="h-[18px] w-[18px]" aria-hidden="true" />
          </div>
          <div>
            <CardTitle>Billing &amp; payments</CardTitle>
            <CardDescription>Monthly totals for the six calendar months through the latest entry</CardDescription>
          </div>
        </div>
        {months.length > 0 ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-medium text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sage" aria-hidden="true" />
              Billed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-primary" aria-hidden="true" />
              Paid
            </span>
          </div>
        ) : null}
      </CardHeader>

      <CardContent>
        {months.length === 0 ? (
          <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-token bg-surface-muted/55 px-5 text-center">
            <BarChart3 className="h-6 w-6 text-ink-faint" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-ink">No financial activity to chart</p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-subtle">
              Monthly billed and paid totals will appear after transactions are recorded.
            </p>
          </div>
        ) : (
          <figure>
            <div
              role="img"
              aria-label="Monthly billed and paid amounts for the latest six recorded months"
              className="grid h-48 grid-cols-6 items-end gap-2 border-b border-token-subtle px-1 pt-4 sm:gap-4 sm:px-3"
            >
              {months.map((month) => {
                const billedHeight =
                  month.billedPaise > 0
                    ? Math.max(5, (month.billedPaise / maximumValue) * 100)
                    : 0;
                const paidHeight =
                  month.paidPaise > 0
                    ? Math.max(5, (month.paidPaise / maximumValue) * 100)
                    : 0;

                return (
                  <div key={month.key} className="flex h-full min-w-0 flex-col items-center justify-end">
                    <div className="flex h-full w-full items-end justify-center gap-1.5">
                      <div
                        title={`${month.label}: billed ${formatINR(month.billedPaise)}`}
                        className="w-[min(34%,24px)] rounded-t-[5px] bg-sage transition-[height]"
                        style={{ height: `${billedHeight}%` }}
                      />
                      <div
                        title={`${month.label}: paid ${formatINR(month.paidPaise)}`}
                        className="w-[min(34%,24px)] rounded-t-[5px] bg-primary transition-[height]"
                        style={{ height: `${paidHeight}%` }}
                      />
                    </div>
                    <span className="mt-2.5 pb-2 text-[11px] font-medium text-ink-subtle">
                      {month.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <figcaption className="sr-only">
              Monthly billed and paid totals. This chart uses recorded transactions only.
            </figcaption>
            <ul className="sr-only">
              {months.map((month) => (
                <li key={month.key}>
                  {month.label}: billed {formatINR(month.billedPaise)}, paid {formatINR(month.paidPaise)}.
                </li>
              ))}
            </ul>
          </figure>
        )}
      </CardContent>
    </Card>
  );
}
