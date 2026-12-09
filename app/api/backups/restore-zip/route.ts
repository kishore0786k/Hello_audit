import { NextResponse } from "next/server";
import { listLocalBackups, restoreLocalBackupFromZipBuffer } from "@/lib/backup";
import { getLedgerBootstrapState } from "@/lib/ledger-repository";
import { assertLocalOnlyMutationRequest } from "@/lib/local-guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertLocalOnlyMutationRequest(request);
  if (blocked) return blocked;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Backup ZIP file is required." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await restoreLocalBackupFromZipBuffer(buffer);
    const state = getLedgerBootstrapState();

    return NextResponse.json({
      restoredBackupId: result.restoredBackupId,
      recoveryBackupPath: result.recoveryBackupPath,
      state,
      backups: listLocalBackups(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to restore backup ZIP.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
