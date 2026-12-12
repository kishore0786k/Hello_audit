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
    ? "border-red-400 focus:border-danger focus:ring-red-200"
    : props.disabled
      ? "border-token border-dashed"
      : "border-token focus:border-primary focus:ring-primary/15";

  const stateClasses = props.disabled
    ? "bg-surface-muted/75 text-ink-subtle cursor-not-allowed"
    : "bg-surface text-ink";

  return (
    <select
      className={`h-11 w-full rounded-[10px] border px-3.5 text-sm transition-colors focus:outline-none focus:ring-2 ${borderClasses} ${stateClasses} ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}
