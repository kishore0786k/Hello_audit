import { NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/api-auth";
import {
  createLocalBackup,
  getBackupsDir,
  listLocalBackups,
} from "@/lib/backup";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authorizeApiRequest(request, { isMutation: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  if (auth.context.mode === "cloud") {
    return NextResponse.json({
      backups: [],
      backupDirectory: "Cloud (Supabase PostgreSQL + Storage)",
      cloudMode: true,
    });
  }

  try {
    return NextResponse.json({
      backups: listLocalBackups(),
      backupDirectory: getBackupsDir(),
      cloudMode: false,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to list backups.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeApiRequest(request, {
    isMutation: true,
    requireJson: true,
  });
  if ("errorResponse" in auth) return auth.errorResponse;

  if (auth.context.mode === "cloud") {
    return NextResponse.json(
      {
        error:
          "Local directory snapshots are only available in the Windows desktop app. Use Download Backup (.zip) or Google Drive Backup on the web.",
      },
      { status: 400 }
    );
  }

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
