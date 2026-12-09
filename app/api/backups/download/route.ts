import { NextResponse } from "next/server";
import { exportBackupAsZipBuffer } from "@/lib/backup";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const backupId = searchParams.get("backupId") ?? undefined;
    const { filename, buffer } = await exportBackupAsZipBuffer(backupId);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to export backup ZIP.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
