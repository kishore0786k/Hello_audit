import { afterEach, describe, expect, it, vi } from "vitest";
import packageJson from "@/package.json";
import { GET } from "@/app/download/route";
import { GET as downloadWindowsInstaller } from "@/app/api/download/windows/route";
import { getWindowsInstallerDownloadUrl } from "@/lib/electron-download";

const CURRENT_RELEASE_TAG = `v${packageJson.version}`;

const TEST_RELEASE_URL =
  "https://github.com/example/supplier-ledger/releases/download/v1.2.3/Supplier%20Ledger%20Setup.exe";
const originalDownloadUrl = process.env.ELECTRON_DOWNLOAD_URL;

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalDownloadUrl === undefined) {
    delete process.env.ELECTRON_DOWNLOAD_URL;
  } else {
    process.env.ELECTRON_DOWNLOAD_URL = originalDownloadUrl;
  }
});

describe("Windows installer download configuration", () => {
  it("accepts a versioned GitHub Release asset for the named installer", () => {
    expect(getWindowsInstallerDownloadUrl(TEST_RELEASE_URL)).toBe(
      TEST_RELEASE_URL
    );
  });

  it.each([
    undefined,
    "",
    "https://github.com/example/supplier-ledger/releases/latest/download/Supplier%20Ledger%20Setup.exe",
    "https://github.com/example/supplier-ledger/releases/download/v1.2.3/Other.exe",
    "https://example.com/releases/download/v1.2.3/Supplier%20Ledger%20Setup.exe",
    "http://github.com/example/supplier-ledger/releases/download/v1.2.3/Supplier%20Ledger%20Setup.exe",
  ])("rejects an unconfigured or non-versioned release URL: %s", (value) => {
    expect(getWindowsInstallerDownloadUrl(value)).toBeNull();
  });

  it("does not send users to GitHub when no installer URL is configured", async () => {
    delete process.env.ELECTRON_DOWNLOAD_URL;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    const response = await GET();
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(html).toContain("Open browser app");
    expect(html).toContain("The Windows installer is not available yet.");
    expect(html).toContain(
      '<button class="button button-disabled" type="button" disabled>Download for Windows</button>'
    );
    expect(html).toContain(`Version ${CURRENT_RELEASE_TAG}`);
    expect(html).not.toContain('class="button button-primary"');
    expect(html).not.toContain("github.com");
  });

  it("renders the configured versioned installer link", async () => {
    process.env.ELECTRON_DOWNLOAD_URL = TEST_RELEASE_URL;
    const response = await GET();
    const html = await response.text();

    expect(html).toContain('href="/api/download/windows" download');
    expect(html).not.toContain("github.com");
    expect(html).toContain("Download for Windows");
  });

  it("discovers a published matching release and still links to the same-site endpoint", async () => {
    delete process.env.ELECTRON_DOWNLOAD_URL;
    const releaseFetch = vi.fn().mockResolvedValue(
      Response.json({
        tag_name: CURRENT_RELEASE_TAG,
        draft: false,
        assets: [
          {
            name: "Supplier Ledger Setup.exe",
            state: "uploaded",
            browser_download_url: TEST_RELEASE_URL,
          },
        ],
      })
    );
    vi.stubGlobal("fetch", releaseFetch);

    const response = await GET();
    const html = await response.text();

    expect(html).toContain('href="/api/download/windows" download');
    expect(html).toContain("Download for Windows");
    expect(html).not.toContain("github.com");
    expect(releaseFetch).toHaveBeenCalledWith(
      expect.stringContaining(`/releases/tags/${CURRENT_RELEASE_TAG}`),
      expect.objectContaining({ headers: { Accept: "application/vnd.github+json" } })
    );
  });

  it("keeps the download page available if release discovery fails", async () => {
    delete process.env.ELECTRON_DOWNLOAD_URL;
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network unavailable")));

    const response = await GET();
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain("The Windows installer is not available yet.");
  });

  it("streams the installer through the application origin", async () => {
    process.env.ELECTRON_DOWNLOAD_URL = TEST_RELEASE_URL;
    const installerBytes = Uint8Array.from([80, 75, 3, 4]);
    const upstreamFetch = vi.fn().mockResolvedValue(
      new Response(installerBytes, {
        headers: { "Content-Length": String(installerBytes.length) },
      })
    );
    vi.stubGlobal("fetch", upstreamFetch);

    const response = await downloadWindowsInstaller(
      new Request("https://supplier-ledger.example/api/download/windows")
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain(
      'filename="Supplier Ledger Setup.exe"'
    );
    expect(response.headers.get("content-length")).toBe("4");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(installerBytes);
    expect(upstreamFetch).toHaveBeenCalledWith(
      TEST_RELEASE_URL,
      expect.objectContaining({ cache: "no-store", redirect: "follow" })
    );
  });

  it("returns a safe unavailable response when no installer is configured", async () => {
    delete process.env.ELECTRON_DOWNLOAD_URL;
    const releaseFetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", releaseFetch);

    const response = await downloadWindowsInstaller(
      new Request("https://supplier-ledger.example/api/download/windows")
    );

    expect(response.status).toBe(503);
    expect(await response.text()).toContain("installer is not available");
    expect(releaseFetch).toHaveBeenCalledTimes(1);
  });

  it("does not expose an upstream release page when the asset is unavailable", async () => {
    process.env.ELECTRON_DOWNLOAD_URL = TEST_RELEASE_URL;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));

    const response = await downloadWindowsInstaller(
      new Request("https://supplier-ledger.example/api/download/windows")
    );

    expect(response.status).toBe(503);
    expect(await response.text()).toContain("installer is not available");
    expect(response.headers.get("location")).toBeNull();
  });
});
