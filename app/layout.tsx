import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { LedgerProvider } from "@/components/providers/LedgerProvider";
import { APP_NAME, SUPPLIER_PROFILE } from "@/constants/ledger";
import { getLedgerBootstrapState } from "@/lib/ledger-repository";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${APP_NAME} — Supplier Transaction Audit Tracker`,
  description: `Private single-supplier transaction ledger and audit tracker for ${SUPPLIER_PROFILE.name}.`,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const initialState = getLedgerBootstrapState();
  const isDark = initialState.settings.appearance.theme === "dark";

  return (
    <html lang="en" className={isDark ? "dark" : undefined}>
      <body>
        <LedgerProvider initialState={initialState}>
          <AppShell>{children}</AppShell>
        </LedgerProvider>
      </body>
    </html>
  );
}
