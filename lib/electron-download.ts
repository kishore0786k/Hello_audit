export const WINDOWS_INSTALLER_ASSET_NAME = "Supplier Ledger Setup.exe";
export const WINDOWS_RELEASES_PAGE_URL =
  "https://github.com/kishore0786k/Hello_audit/releases";
const ACCEPTED_WINDOWS_ASSET_NAMES = new Set([
  WINDOWS_INSTALLER_ASSET_NAME,
  "Supplier.Ledger.Setup.exe",
]);

/**
 * Accept only direct, version-tagged GitHub Release links for our installer.
 * A blank or malformed value keeps the download action unavailable.
 */
export function getWindowsInstallerDownloadUrl(
  configuredUrl: string | undefined
): string | null {
  const value = configuredUrl?.trim();
  if (!value) return null;

  try {
    const url = new URL(value);
    const segments = decodeURIComponent(url.pathname).split("/");
    const isVersionedReleaseAsset =
      url.protocol === "https:" &&
      url.hostname === "github.com" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      segments.length === 7 &&
      segments[0] === "" &&
      Boolean(segments[1]) &&
      Boolean(segments[2]) &&
      segments[3] === "releases" &&
      segments[4] === "download" &&
      Boolean(segments[5]) &&
      segments[5].toLowerCase() !== "latest" &&
      ACCEPTED_WINDOWS_ASSET_NAMES.has(segments[6]);

    return isVersionedReleaseAsset ? url.toString() : null;
  } catch {
    return null;
  }
}
