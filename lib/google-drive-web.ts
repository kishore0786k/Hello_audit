import crypto from "node:crypto";

export const GOOGLE_DRIVE_AUTH_COOKIE = "sl_gdrive_auth";
export const GOOGLE_DRIVE_OAUTH_COOKIE = "sl_gdrive_oauth";

export interface StoredGoogleDriveSession {
  email: string;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

export function getWebGoogleDriveConfig(): {
  clientId: string;
  clientSecret: string;
  configured: boolean;
} {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? "";
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

function getCookieEncryptionKey(): Buffer {
  const secret =
    process.env.GOOGLE_OAUTH_COOKIE_SECRET?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  if (!secret) {
    throw new Error("Server encryption secret is not configured.");
  }
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptCookiePayload(payload: unknown): string {
  const key = getCookieEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64url");
}

export function decryptCookiePayload<T>(token: string | undefined): T | null {
  if (!token) return null;
  try {
    const raw = Buffer.from(token, "base64url");
    if (raw.byteLength < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const key = getCookieEncryptionKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return JSON.parse(plaintext.toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function createPkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
  state: string;
} {
  const codeVerifier = crypto.randomBytes(48).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  const state = crypto.randomBytes(24).toString("base64url");
  return { codeVerifier, codeChallenge, state };
}

export async function refreshWebGoogleAccessToken(
  session: StoredGoogleDriveSession
): Promise<StoredGoogleDriveSession> {
  if (session.expiresAt > Date.now() + 60_000) {
    return session;
  }
  const { clientId, clientSecret, configured } = getWebGoogleDriveConfig();
  if (!configured) {
    throw new Error("Google Drive OAuth is not configured on the server.");
  }
  if (!session.refreshToken) {
    throw new Error("Google Drive session expired. Please reconnect.");
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: session.refreshToken,
      grant_type: "refresh_token",
    }).toString(),
  });

  const data = (await res.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  } | null;

  if (!res.ok || !data?.access_token) {
    throw new Error(
      data?.error_description ||
        data?.error ||
        "Could not refresh Google Drive access token."
    );
  }

  return {
    ...session,
    accessToken: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
  };
}
