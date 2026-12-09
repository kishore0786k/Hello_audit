import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { validateAttachmentFile } from "@/lib/attachments";
import { getAttachmentsDir } from "@/lib/db";
import { saveUploadedAttachmentRecord } from "@/lib/ledger-repository";
import { assertLocalOnlyMutationRequest } from "@/lib/local-guard";
import type { AllowedAttachmentMimeType, InvoiceAttachment } from "@/types/ledger";

export const dynamic = "force-dynamic";

const EXT_BY_MIME: Record<AllowedAttachmentMimeType, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export async function POST(request: Request) {
  const blocked = assertLocalOnlyMutationRequest(request);
  if (blocked) return blocked;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const transactionIdRaw = formData.get("transactionId");
    const transactionId =
      typeof transactionIdRaw === "string" && transactionIdRaw.trim()
        ? transactionIdRaw.trim()
        : "pending";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing attachment file." },
        { status: 400 }
      );
    }

    const validationError = validateAttachmentFile({
      name: file.name,
      type: file.type,
      size: file.size,
    });
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const mimeType = file.type as AllowedAttachmentMimeType;
    const id = `att-${crypto.randomUUID()}`;
    const ext = EXT_BY_MIME[mimeType];
    const storageDir = getAttachmentsDir();
    const storagePath = path.join(storageDir, `${id}${ext}`);

    const buffer = Buffer.from(await file.arrayBuffer());
    await fs.writeFile(storagePath, buffer);

    const attachment: InvoiceAttachment = {
      id,
      transactionId,
      filename: file.name,
      mimeType,
      sizeBytes: file.size,
      previewUrl: `/api/attachments/${encodeURIComponent(id)}`,
      createdAt: new Date().toISOString(),
    };

    saveUploadedAttachmentRecord(attachment, storagePath);

    return NextResponse.json({ attachment }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to upload attachment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
