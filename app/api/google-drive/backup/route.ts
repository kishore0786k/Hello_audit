import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/api-auth";
import { exportBackupAsZipBuffer } from "@/lib/backup";
import { buildCloudBackupZip } from "@/lib/cloud-backup";
import {
  decryptCookiePayload,
  encryptCookiePayload,
  GOOGLE_DRIVE_AUTH_COOKIE,
  refreshWebGoogleAccessToken,
  type StoredGoogleDriveSession,
} from "@/lib/google-drive-web";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await authorizeApiRequest(request, { isMutation: true });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(GOOGLE_DRIVE_AUTH_COOKIE)?.value;
    const stored = decryptCookiePayload<StoredGoogleDriveSession>(rawCookie);
    if (!stored) {
      return NextResponse.json(
        { error: "Connect a Google Drive account before backing up." },
        { status: 401 }
      );
    }

    const refreshed = await refreshWebGoogleAccessToken(stored);
    if (refreshed.accessToken !== stored.accessToken) {
      cookieStore.set(
        GOOGLE_DRIVE_AUTH_COOKIE,
        encryptCookiePayload(refreshed),
        {
          httpOnly: true,
          sameSite: "lax",
          secure: new URL(request.url).origin.startsWith("https://"),
          path: "/",
          maxAge: 60 * 60 * 24 * 30,
        }
      );
    }

    const { filename, buffer } =
      auth.context.mode === "cloud"
        ? await buildCloudBackupZip(
            auth.context.supabase,
            auth.context.user.id
          )
        : await exportBackupAsZipBuffer();

    const boundary = `supplier-ledger-${crypto.randomBytes(8).toString("hex")}`;
    const metadataPart = JSON.stringify({
      name: filename,
      mimeType: "application/zip",
    });

    const multipartBody = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataPart}\r\n`
      ),
      Buffer.from(`--${boundary}\r\nContent-Type: application/zip\r\n\r\n`),
      buffer,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const uploadRes = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${refreshed.accessToken}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );

    const uploadData = (await uploadRes.json().catch(() => null)) as {
      id?: string;
      name?: string;
      webViewLink?: string;
      error?: { message?: string };
    } | null;

    if (!uploadRes.ok || !uploadData?.id) {
      return NextResponse.json(
        {
          error:
            uploadData?.error?.message ||
            "Failed to upload backup to Google Drive.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      filename: uploadData.name || filename,
      webViewLink: uploadData.webViewLink || null,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Google Drive backup failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
