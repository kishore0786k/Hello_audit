import type { InputHTMLAttributes } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
  prefixText?: string;
}

export function Input({
  hasError = false,
  prefixText,
  className = "",
  ...props
}: InputProps) {
  const borderClasses = hasError
    ? "border-red-400 focus:border-red-500 focus:ring-red-200 dark:border-red-500/80 dark:focus:border-red-400 dark:focus:ring-red-900/50"
    : props.disabled
      ? "border-token border-dashed"
      : "border-token focus:border-sapphire focus:ring-[#3157B7]/20 dark:focus:ring-[#6B8EE6]/25";

  const stateClasses = props.disabled
    ? "bg-surface-muted/75 text-ink-subtle cursor-not-allowed"
    : "bg-surface text-ink dark:bg-[#0B1528]";

  if (prefixText) {
    return (
      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3 text-sm font-medium text-ink-subtle"
        >
          {prefixText}
        </span>
        <input
          className={`h-10 w-full rounded-md border pl-7 pr-3 text-sm transition-colors placeholder:text-ink-subtle/70 focus:outline-none focus:ring-2 ${borderClasses} ${stateClasses} ${className}`}
          {...props}
        />
      </div>
    );
  }

  return (
    <input
      className={`h-10 w-full rounded-md border px-3 text-sm transition-colors placeholder:text-ink-subtle/70 focus:outline-none focus:ring-2 ${borderClasses} ${stateClasses} ${className}`}
      {...props}
    />
  );
}
