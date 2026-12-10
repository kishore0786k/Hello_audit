import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/api-auth";
import {
  decryptCookiePayload,
  encryptCookiePayload,
  getWebGoogleDriveConfig,
  GOOGLE_DRIVE_AUTH_COOKIE,
  GOOGLE_DRIVE_OAUTH_COOKIE,
} from "@/lib/google-drive-web";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authorizeApiRequest(request, { isMutation: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  const url = new URL(request.url);
  const origin = url.origin;
  const errorParam = url.searchParams.get("error");
  const codeParam = url.searchParams.get("code");
  const stateParam = url.searchParams.get("state");

  const cookieStore = await cookies();
  const oauthState = decryptCookiePayload<{
    codeVerifier: string;
    state: string;
    redirectUri: string;
  }>(cookieStore.get(GOOGLE_DRIVE_OAUTH_COOKIE)?.value);

  cookieStore.delete(GOOGLE_DRIVE_OAUTH_COOKIE);

  if (errorParam) {
    return NextResponse.redirect(
      `${origin}/settings?gdrive_error=${encodeURIComponent(
        `Google authorization failed: ${errorParam}`
      )}`
    );
  }

  if (!codeParam || !stateParam || !oauthState || oauthState.state !== stateParam) {
    return NextResponse.redirect(
      `${origin}/settings?gdrive_error=${encodeURIComponent(
        "Invalid or expired Google OAuth state."
      )}`
    );
  }

  const { clientId, clientSecret, configured } = getWebGoogleDriveConfig();
  if (!configured) {
    return NextResponse.redirect(
      `${origin}/settings?gdrive_error=${encodeURIComponent(
        "Google Drive OAuth is not configured on the server."
      )}`
    );
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code: codeParam,
      code_verifier: oauthState.codeVerifier,
      redirect_uri: oauthState.redirectUri,
      grant_type: "authorization_code",
    }).toString(),
  });

  const tokenData = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  } | null;

  if (!tokenRes.ok || !tokenData?.access_token) {
    return NextResponse.redirect(
      `${origin}/settings?gdrive_error=${encodeURIComponent(
        tokenData?.error_description ||
          tokenData?.error ||
          "Failed to exchange Google authorization code."
      )}`
    );
  }

  const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const userData = (await userRes.json().catch(() => null)) as {
    email?: string;
  } | null;
  const email = userData?.email || "Connected Google Account";

  cookieStore.set(
    GOOGLE_DRIVE_AUTH_COOKIE,
    encryptCookiePayload({
      email,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || null,
      expiresAt: Date.now() + (Number(tokenData.expires_in) || 3600) * 1000,
    }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: origin.startsWith("https://"),
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    }
  );

  return NextResponse.redirect(
    `${origin}/settings?gdrive=connected`
  );
}
