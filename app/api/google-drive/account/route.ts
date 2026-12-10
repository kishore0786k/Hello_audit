import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/api-auth";
import {
  decryptCookiePayload,
  getWebGoogleDriveConfig,
  GOOGLE_DRIVE_AUTH_COOKIE,
  type StoredGoogleDriveSession,
} from "@/lib/google-drive-web";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authorizeApiRequest(request, { isMutation: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  const { configured } = getWebGoogleDriveConfig();
  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(GOOGLE_DRIVE_AUTH_COOKIE)?.value;
  const session = decryptCookiePayload<StoredGoogleDriveSession>(rawCookie);

  return NextResponse.json({
    configured,
    email: session?.email ?? null,
  });
}
