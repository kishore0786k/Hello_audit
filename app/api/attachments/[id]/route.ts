import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/api-auth";
import { getAttachmentsDir } from "@/lib/db";
import { getAttachmentRecordById } from "@/lib/ledger-repository";
import { downloadCloudAttachment } from "@/lib/supabase-repository";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeApiRequest(request, { isMutation: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;

    if (auth.context.mode === "cloud") {
      const file = await downloadCloudAttachment(
        auth.context.supabase,
        auth.context.user.id,
        id
      );
      if (!file) {
        return NextResponse.json(
          { error: "Attachment not found." },
          { status: 404 }
        );
      }
      return new NextResponse(new Uint8Array(file.data), {
        status: 200,
        headers: {
          "Content-Type": file.mimeType,
          "Content-Length": String(file.data.byteLength),
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    }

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
