import {
  resolveWindowsInstallerDownloadUrl,
  WINDOWS_INSTALLER_ASSET_NAME,
} from "@/lib/electron-download";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

function unavailable(status: number): Response {
  return new Response("The Windows installer is not available right now.", {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const installerUrl = await resolveWindowsInstallerDownloadUrl(
    process.env.ELECTRON_DOWNLOAD_URL
  );
  if (!installerUrl) return unavailable(503);

  const range = request.headers.get("range");
  if (range && !/^bytes=(?:\d+-\d*|-(?:\d+))$/.test(range)) {
    return unavailable(416);
  }

  try {
    const upstream = await fetch(installerUrl, {
      cache: "no-store",
      headers: range ? { Range: range } : undefined,
      redirect: "follow",
    });

    if (!upstream.ok || !upstream.body) {
      return unavailable(upstream.status === 404 ? 503 : 502);
    }

    const headers = new Headers({
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${WINDOWS_INSTALLER_ASSET_NAME}"`,
      "Content-Type": "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });

    for (const headerName of [
      "accept-ranges",
      "content-length",
      "content-range",
    ]) {
      const value = upstream.headers.get(headerName);
      if (value && (headerName !== "content-length" || /^\d+$/.test(value))) {
        headers.set(headerName, value);
      }
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch {
    return unavailable(502);
  }
}
