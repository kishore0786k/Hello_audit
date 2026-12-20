import packageJson from "@/package.json";

export const WINDOWS_INSTALLER_ASSET_NAME = "Supplier Ledger Setup.exe";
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

interface GitHubReleaseAsset {
  name?: string;
  state?: string;
  browser_download_url?: string;
}

interface GitHubRelease {
  tag_name?: string;
  draft?: boolean;
  assets?: GitHubReleaseAsset[];
}

/**
 * Use an explicit URL when configured; otherwise discover the matching
 * published release asset from the repository's existing Electron Builder
 * GitHub publisher configuration.
 */
export async function resolveWindowsInstallerDownloadUrl(
  configuredUrl: string | undefined
): Promise<string | null> {
  const configuredInstallerUrl = getWindowsInstallerDownloadUrl(configuredUrl);
  if (configuredInstallerUrl) return configuredInstallerUrl;

  const publisher = packageJson.build.publish.find(
    (entry) => entry.provider === "github"
  );
  if (!publisher) return null;

  const tag = `v${packageJson.version}`;
  try {
    const releaseResponse = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(publisher.owner)}/${encodeURIComponent(publisher.repo)}/releases/tags/${encodeURIComponent(tag)}`,
      {
        cache: "force-cache",
        headers: { Accept: "application/vnd.github+json" },
        next: { revalidate: 300 },
      }
    );
    if (!releaseResponse.ok) return null;

    const release = (await releaseResponse.json()) as GitHubRelease;
    if (release.draft || release.tag_name !== tag) return null;

    const asset = release.assets?.find(
      (candidate) =>
        candidate.state === "uploaded" &&
        ACCEPTED_WINDOWS_ASSET_NAMES.has(candidate.name ?? "")
    );
    return getWindowsInstallerDownloadUrl(asset?.browser_download_url);
  } catch {
    return null;
  }
}
