import { NextResponse } from "next/server";
import { buildAuditHistoryCsv, getExportDateStamp } from "@/lib/export-csv";
import { getLedgerBootstrapState } from "@/lib/ledger-repository";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = getLedgerBootstrapState();
    const csv = buildAuditHistoryCsv(state);
    const dateStamp = getExportDateStamp();

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="SupplierLedger_AuditHistory_${dateStamp}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to export audit history CSV.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
