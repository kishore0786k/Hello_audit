import { afterEach, describe, expect, it } from "vitest";
import { GET } from "@/app/download/route";
import {
  getWindowsInstallerDownloadUrl,
  WINDOWS_RELEASES_PAGE_URL,
} from "@/lib/electron-download";

const TEST_RELEASE_URL =
  "https://github.com/example/supplier-ledger/releases/download/v1.2.3/Supplier%20Ledger%20Setup.exe";
const originalDownloadUrl = process.env.ELECTRON_DOWNLOAD_URL;

afterEach(() => {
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

  it("renders a browser option and a working release-page fallback when no URL is configured", async () => {
    delete process.env.ELECTRON_DOWNLOAD_URL;
    const response = await GET();
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(html).toContain("Open browser app");
    expect(html).toContain("No public Windows installer is configured yet.");
    expect(html).toContain(
      `<a class="button button-secondary" href="${WINDOWS_RELEASES_PAGE_URL}">View Windows releases</a>`
    );
    expect(html).toContain("Version v0.1.0");
    expect(html).not.toContain('class="button button-primary"');
  });

  it("renders the configured versioned installer link", async () => {
    process.env.ELECTRON_DOWNLOAD_URL = TEST_RELEASE_URL;
    const response = await GET();
    const html = await response.text();

    expect(html).toContain(
      'href="https://github.com/example/supplier-ledger/releases/download/v1.2.3/Supplier%20Ledger%20Setup.exe"'
    );
    expect(html).not.toContain(" download>");
    expect(html).toContain("Download for Windows");
  });
});
