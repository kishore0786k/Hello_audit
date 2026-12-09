"use client";

import type { ReactNode } from "react";
import { useLedger } from "@/components/providers/LedgerProvider";
import { APP_NAME } from "@/constants/ledger";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumb?: string;
  badge?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({
  title,
  subtitle,
  breadcrumb,
  badge,
  actions,
}: PageHeaderProps) {
  const { settings } = useLedger();

  return (
    <header className="mb-6 flex flex-col gap-3 border-b border-token pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-medium tracking-wide text-ink-subtle">
          {breadcrumb ? (
            <>
              {breadcrumb} <span aria-hidden="true">•</span>{" "}
              {settings.supplier.name}
            </>
          ) : (
            <>
              {APP_NAME} <span aria-hidden="true">•</span>{" "}
              {settings.supplier.name}
            </>
          )}
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-ink sm:text-[26px]">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1 text-sm text-ink-muted">
            {subtitle}
          </p>
        ) : null}
      </div>
      {badge || actions ? (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {badge}
          {actions}
        </div>
      ) : null}
    </header>
  );
}
