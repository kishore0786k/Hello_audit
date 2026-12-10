import { NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/api-auth";
import { buildAuditHistoryCsv, getExportDateStamp } from "@/lib/export-csv";
import { getLedgerBootstrapState } from "@/lib/ledger-repository";
import { getCloudLedgerBootstrapState } from "@/lib/supabase-repository";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authorizeApiRequest(request, { isMutation: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const state =
      auth.context.mode === "cloud"
        ? await getCloudLedgerBootstrapState(
            auth.context.supabase,
            auth.context.user.id
          )
        : getLedgerBootstrapState();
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
