import type { ReactNode } from "react";

export type BadgeTone =
  | "payable"
  | "settled"
  | "advance"
  | "pending"
  | "neutral"
  | "planned"
  | "danger";

interface StatusBadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
  title?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  payable:
    "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200",
  settled:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200",
  advance:
    "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-200",
  pending:
    "border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200",
  neutral:
    "border-token bg-surface-muted text-ink-muted",
  planned:
    "border-token bg-surface-subtle text-ink-subtle",
  danger:
    "border-red-200 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200",
};

export function StatusBadge({
  tone = "neutral",
  children,
  className = "",
  title,
}: StatusBadgeProps) {
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
