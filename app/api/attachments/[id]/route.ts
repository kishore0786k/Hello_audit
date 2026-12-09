import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getAttachmentsDir } from "@/lib/db";
import { getAttachmentRecordById } from "@/lib/ledger-repository";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const record = getAttachmentRecordById(id);
    if (!record) {
      return NextResponse.json(
        { error: "Attachment not found." },
        { status: 404 }
      );
    }

    const attachmentsDir = path.resolve(getAttachmentsDir());
    const resolvedPath = path.resolve(record.storage_path);
    if (!resolvedPath.startsWith(attachmentsDir + path.sep)) {
      return NextResponse.json(
        { error: "Invalid attachment path." },
        { status: 403 }
      );
    }

    const data = await fs.readFile(resolvedPath);
    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": record.mime_type,
        "Content-Length": String(data.byteLength),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load attachment.";
    return NextResponse.json({ error: message }, { status: 404 });
  }
}
