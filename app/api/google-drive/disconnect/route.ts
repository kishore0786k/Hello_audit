import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/api-auth";
import {
  decryptCookiePayload,
  GOOGLE_DRIVE_AUTH_COOKIE,
  type StoredGoogleDriveSession,
} from "@/lib/google-drive-web";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await authorizeApiRequest(request, { isMutation: true });
  if ("errorResponse" in auth) return auth.errorResponse;

  const cookieStore = await cookies();
  const session = decryptCookiePayload<StoredGoogleDriveSession>(
    cookieStore.get(GOOGLE_DRIVE_AUTH_COOKIE)?.value
  );
  cookieStore.delete(GOOGLE_DRIVE_AUTH_COOKIE);

  if (session?.accessToken) {
    void fetch(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(
        session.accessToken
      )}`,
      { method: "POST" }
    ).catch(() => {});
  }

  return NextResponse.json({ disconnected: true });
}
