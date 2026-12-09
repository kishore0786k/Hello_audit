const crypto = require("node:crypto");

const GOOGLE_DRIVE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/drive.file",
];

function isGoogleDriveClientIdConfigured(clientId) {
  return (
    typeof clientId === "string" &&
    /^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(clientId.trim()) &&
    !/replace|placeholder|your_/i.test(clientId)
  );
}

function createCodeChallenge(verifier) {
  if (
    typeof verifier !== "string" ||
    verifier.length < 43 ||
    verifier.length > 128 ||
    !/^[A-Za-z0-9._~-]+$/.test(verifier)
  ) {
    throw new Error("Invalid OAuth PKCE verifier.");
  }

  return crypto.createHash("sha256").update(verifier).digest("base64url");
}

function buildGoogleDriveAuthorizationUrl({
  clientId,
  redirectUri,
  state,
  codeChallenge,
}) {
  if (
    !isGoogleDriveClientIdConfigured(clientId) ||
    !redirectUri ||
    !state ||
    !codeChallenge
  ) {
    throw new Error("Google Drive OAuth is not configured.");
  }

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_DRIVE_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("prompt", "consent select_account");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

module.exports = {
  GOOGLE_DRIVE_SCOPES,
  buildGoogleDriveAuthorizationUrl,
  createCodeChallenge,
  isGoogleDriveClientIdConfigured,
};
