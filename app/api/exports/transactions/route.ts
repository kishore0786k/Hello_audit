import { NextResponse } from "next/server";
import { buildTransactionsCsv, getExportDateStamp } from "@/lib/export-csv";
import { getLedgerBootstrapState } from "@/lib/ledger-repository";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = getLedgerBootstrapState();
    const csv = buildTransactionsCsv(state);
    const dateStamp = getExportDateStamp();

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="SupplierLedger_Transactions_${dateStamp}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to export transactions CSV.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
