import type { SelectHTMLAttributes } from "react";

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export function Select({
  hasError = false,
  className = "",
  children,
  ...props
}: SelectProps) {
  const borderClasses = hasError
    ? "border-red-400 focus:border-red-500 focus:ring-red-200 dark:border-red-500/80 dark:focus:border-red-400 dark:focus:ring-red-900/50"
    : props.disabled
      ? "border-token border-dashed"
      : "border-token focus:border-sapphire focus:ring-[#3157B7]/20 dark:focus:ring-[#6B8EE6]/25";

  const stateClasses = props.disabled
    ? "bg-surface-muted/75 text-ink-subtle cursor-not-allowed"
    : "bg-surface text-ink dark:bg-[#0B1528]";

  return (
    <select
      className={`h-10 w-full rounded-md border px-3 text-sm transition-colors focus:outline-none focus:ring-2 ${borderClasses} ${stateClasses} ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}
