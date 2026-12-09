import type { ReactNode } from "react";

export type BadgeTone =
  | "payable"
  | "settled"
  | "advance"
  | "pending"
  | "neutral"
  | "planned";

interface StatusBadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  payable:
    "border-[#D5A343]/55 bg-[#FBF4E4] text-[#855C12] dark:border-[#D5A343]/50 dark:bg-[#2B2210] dark:text-[#ECC26B]",
  settled:
    "border-[#087F68]/40 bg-[#EBF7F4] text-[#066351] dark:border-[#0D9488]/50 dark:bg-[#0B2923] dark:text-[#4CD4B5]",
  advance:
    "border-[#3157B7]/40 bg-[#EDF2FC] text-[#244394] dark:border-[#6B8EE6]/45 dark:bg-[#13244A] dark:text-[#96B4F8]",
  pending:
    "border-[#D5A343] bg-[#F7E9C9] text-[#78520E] dark:border-[#E4B65D]/70 dark:bg-[#352811] dark:text-[#F4CE7C]",
  neutral:
    "border-token bg-surface-muted text-ink dark:border-[#2B416E] dark:bg-[#182A4E] dark:text-[#E9EFF8]",
  planned:
    "border-token bg-surface-subtle text-ink-subtle dark:border-[#243861] dark:bg-[#132240] dark:text-[#8FA1BF]",
};

export function StatusBadge({
  tone = "neutral",
  children,
  className = "",
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
