import { NextResponse } from "next/server";
import {
  createLocalBackup,
  getBackupsDir,
  listLocalBackups,
} from "@/lib/backup";
import { assertLocalOnlyMutationRequest } from "@/lib/local-guard";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({
      backups: listLocalBackups(),
      backupDirectory: getBackupsDir(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to list backups.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const blocked = assertLocalOnlyMutationRequest(request, {
    requireJson: true,
  });
  if (blocked) return blocked;

  try {
    const backup = await createLocalBackup();
    return NextResponse.json(
      {
        backup,
        backups: listLocalBackups(),
      },
      { status: 201 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create backup.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
