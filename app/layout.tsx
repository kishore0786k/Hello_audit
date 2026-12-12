import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { LedgerProvider } from "@/components/providers/LedgerProvider";
import { APP_NAME, SUPPLIER_PROFILE } from "@/constants/ledger";
import { getLedgerBootstrapState } from "@/lib/ledger-repository";
import { getCloudLedgerBootstrapState } from "@/lib/supabase-repository";
import {
  getAuthenticatedCloudContext,
  isCloudMode,
} from "@/lib/supabase/server";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${APP_NAME} — Supplier Transaction Audit Tracker`,
  description: `Private single-supplier transaction ledger and audit tracker for ${SUPPLIER_PROFILE.name}.`,
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const storageMode = isCloudMode() ? "cloud" : "sqlite";
  if (storageMode === "cloud") {
    const cloud = await getAuthenticatedCloudContext();
    if (!cloud) {
      return (
        <html lang="en">
          <body>{children}</body>
        </html>
      );
    }

    const initialState = await getCloudLedgerBootstrapState(
      cloud.supabase,
      cloud.user.id
    );
    const isDark = initialState.settings.appearance.theme === "dark";

    return (
      <html lang="en" className={isDark ? "dark" : undefined}>
        <body>
          <LedgerProvider initialState={initialState} storageMode={storageMode}>
            <AppShell>{children}</AppShell>
          </LedgerProvider>
        </body>
      </html>
    );
  }

  const initialState = getLedgerBootstrapState();
  const isDark = initialState.settings.appearance.theme === "dark";

  return (
    <html lang="en" className={isDark ? "dark" : undefined}>
      <body>
        <LedgerProvider initialState={initialState} storageMode={storageMode}>
          <AppShell>{children}</AppShell>
        </LedgerProvider>
      </body>
    </html>
  );
}
