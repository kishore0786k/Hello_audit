import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/api-auth";
import {
  createPkcePair,
  encryptCookiePayload,
  getWebGoogleDriveConfig,
  GOOGLE_DRIVE_OAUTH_COOKIE,
} from "@/lib/google-drive-web";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authorizeApiRequest(request, { isMutation: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  const origin = new URL(request.url).origin;
  const { clientId, configured } = getWebGoogleDriveConfig();
  if (!configured) {
    return NextResponse.redirect(
      `${origin}/settings?gdrive_error=${encodeURIComponent(
        "Google Drive Web OAuth is not configured. Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET."
      )}`
    );
  }

  const { codeVerifier, codeChallenge, state } = createPkcePair();
  const redirectUri = `${origin}/api/google-drive/callback`;

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set(
    "scope",
    "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email"
  );
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent select_account");
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", state);

  const cookieStore = await cookies();
  cookieStore.set(
    GOOGLE_DRIVE_OAUTH_COOKIE,
    encryptCookiePayload({ codeVerifier, state, redirectUri }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: origin.startsWith("https://"),
      path: "/",
      maxAge: 600,
    }
  );

  return NextResponse.redirect(authUrl.toString());
}
