import { NextResponse } from "next/server";
import { listLocalBackups, restoreLocalBackup } from "@/lib/backup";
import { getLedgerBootstrapState } from "@/lib/ledger-repository";
import { assertLocalOnlyMutationRequest } from "@/lib/local-guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertLocalOnlyMutationRequest(request, {
    requireJson: true,
  });
  if (blocked) return blocked;

  try {
    const body = (await request.json()) as { backupId?: string };
    if (!body.backupId || typeof body.backupId !== "string") {
      return NextResponse.json(
        { error: "Backup ID is required." },
        { status: 400 }
      );
    }

    const result = await restoreLocalBackup(body.backupId);
    const state = getLedgerBootstrapState();

    return NextResponse.json({
      restoredBackupId: result.restoredBackupId,
      recoveryBackupPath: result.recoveryBackupPath,
      state,
      backups: listLocalBackups(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to restore backup.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
