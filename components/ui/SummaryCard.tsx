import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";

export type SummaryCardTone = "default" | "sapphire" | "emerald" | "teal";

interface SummaryCardProps {
  label: string;
  value: string;
  description?: string;
  prominent?: boolean;
  tone?: SummaryCardTone;
  badge?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

const CARD_TONE_CLASSES: Record<SummaryCardTone, string> = {
  default: "border-token bg-surface",
  sapphire: "border-kpi-sapphire-border bg-kpi-sapphire",
  emerald: "border-kpi-emerald-border bg-kpi-emerald",
  teal: "border-kpi-teal-border bg-kpi-teal",
};

const ICON_TONE_CLASSES: Record<SummaryCardTone, string> = {
  default: "border-token bg-surface-subtle text-ink-muted",
  sapphire: "border-kpi-sapphire-border bg-surface text-sapphire",
  emerald: "border-kpi-emerald-border bg-surface text-emerald-brand",
  teal: "border-kpi-teal-border bg-surface text-teal-brand",
};

export function SummaryCard({
  label,
  value,
  description,
  prominent = false,
  tone = "default",
  badge,
  icon,
  className = "",
}: SummaryCardProps) {
  return (
    <Card
      className={`${
        prominent
          ? "border-[#101D38]/25 bg-surface ring-1 ring-[#101D38]/8 dark:border-[#D5A343]/40 dark:ring-[#D5A343]/15"
          : CARD_TONE_CLASSES[tone]
      } ${className}`}
    >
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p
                className={`text-[11px] font-semibold tracking-wider whitespace-nowrap uppercase ${
                  prominent ? "text-ink" : "text-ink-subtle"
                }`}
              >
                {label}
              </p>
              {badge}
            </div>
            <p
              className={`mt-2 font-semibold tracking-tight tabular-nums text-ink ${
                prominent ? "text-3xl sm:text-[32px]" : "text-xl sm:text-2xl"
              }`}
            >
              {value}
            </p>
          </div>
          {icon ? (
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${
                prominent
                  ? "border-[#101D38] bg-[#101D38] text-[#F6F3EC] dark:border-[#3157B7] dark:bg-[#3157B7] dark:text-white"
                  : ICON_TONE_CLASSES[tone]
              }`}
              aria-hidden="true"
            >
              {icon}
            </div>
          ) : null}
        </div>
        {description ? (
          <p className="mt-2.5 text-xs leading-relaxed text-ink-subtle">
            {description}
          </p>
        ) : null}
      </div>
    </Card>
  );
}
