import type { ButtonHTMLAttributes } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonSize = "sm" | "md";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#101D38] text-[#F6F3EC] hover:bg-[#17294D] focus-visible:ring-[#3157B7] disabled:bg-slate-300 disabled:text-slate-500 dark:bg-[#3157B7] dark:text-white dark:hover:bg-[#3B64CA] dark:focus-visible:ring-[#6B8EE6] dark:focus-visible:ring-offset-[#0A1222] dark:disabled:bg-[#1C2D50] dark:disabled:text-[#8FA1BF]",
  secondary:
    "bg-surface text-ink border border-token hover:bg-surface-subtle focus-visible:ring-sapphire disabled:bg-surface-muted/60 disabled:text-ink-subtle dark:focus-visible:ring-offset-[#0A1222]",
  ghost:
    "bg-transparent text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:ring-sapphire disabled:text-ink-subtle dark:focus-visible:ring-offset-[#0A1222]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-9.5 px-4 text-sm",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    />
  );
}
