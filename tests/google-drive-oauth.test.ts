import { describe, expect, it } from "vitest";
import {
  buildGoogleDriveAuthorizationUrl,
  createCodeChallenge,
  isGoogleDriveClientIdConfigured,
} from "../electron/google-drive-oauth.cjs";

describe("Google Drive desktop OAuth helpers", () => {
  it("does not treat the shipped client ID placeholder as configured", () => {
    expect(
      isGoogleDriveClientIdConfigured(
        "REPLACE_WITH_GOOGLE_DESKTOP_OAUTH_CLIENT_ID.apps.googleusercontent.com"
      )
    ).toBe(false);
    expect(
      isGoogleDriveClientIdConfigured(
        "123456789-example.apps.googleusercontent.com"
      )
    ).toBe(true);
  });

  it("creates a PKCE S256 challenge from a valid verifier", () => {
    const challenge = createCodeChallenge("a".repeat(43));
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(() => createCodeChallenge("short")).toThrow(
      "Invalid OAuth PKCE verifier."
    );
  });

  it("requests offline Drive file access and allows account selection", () => {
    const url = new URL(
      buildGoogleDriveAuthorizationUrl({
        clientId: "123456789-example.apps.googleusercontent.com",
        redirectUri: "http://127.0.0.1:45678/oauth2callback",
        state: "secure-random-state",
        codeChallenge: "secure-random-challenge",
      })
    );

    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://127.0.0.1:45678/oauth2callback"
    );
    expect(url.searchParams.get("state")).toBe("secure-random-state");
    expect(url.searchParams.get("prompt")).toBe("consent select_account");
    expect(url.searchParams.get("scope")).toContain(
      "https://www.googleapis.com/auth/drive.file"
    );
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  });
});
