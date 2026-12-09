import type { ReactNode } from "react";

interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
}

export function FormField({
  id,
  label,
  required = false,
  hint,
  error,
  children,
}: FormFieldProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={id}
          className="block text-[13px] font-medium text-ink-muted"
        >
          {label}
          {required ? (
            <span
              className="ml-0.5 text-red-600 dark:text-red-400"
              aria-hidden="true"
            >
              *
            </span>
          ) : null}
        </label>
        {hint && !error ? (
          <span className="text-[11px] font-medium text-ink-subtle">
            {hint}
          </span>
        ) : null}
      </div>
      {children}
      {error ? (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
