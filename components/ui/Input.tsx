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
    ? "border-red-400 focus:border-danger focus:ring-red-200"
    : props.disabled
      ? "border-token border-dashed"
      : "border-token focus:border-primary focus:ring-primary/15";

  const stateClasses = props.disabled
    ? "bg-surface-muted/75 text-ink-subtle cursor-not-allowed"
    : "bg-surface text-ink";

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
          className={`h-11 w-full rounded-[10px] border pl-8 pr-3 text-sm transition-colors placeholder:text-ink-faint focus:outline-none focus:ring-2 ${borderClasses} ${stateClasses} ${className}`}
          {...props}
        />
      </div>
    );
  }

  return (
    <input
      className={`h-11 w-full rounded-[10px] border px-3.5 text-sm transition-colors placeholder:text-ink-faint focus:outline-none focus:ring-2 ${borderClasses} ${stateClasses} ${className}`}
      {...props}
    />
  );
}
