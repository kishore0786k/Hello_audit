import { NextResponse } from "next/server";

const ALLOWED_LOCAL_HOSTNAMES = new Set(["127.0.0.1", "localhost", "::1"]);

function extractHostname(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith("[")) {
    const endBracket = trimmed.indexOf("]");
    return endBracket > 0 ? trimmed.slice(1, endBracket) : trimmed;
  }
  const colonIdx = trimmed.indexOf(":");
  return colonIdx > 0 ? trimmed.slice(0, colonIdx) : trimmed;
}

/**
 * Enforces local-only mutation access (127.0.0.1 / localhost) and blocks cross-origin CSRF.
 * Returns a 403/415 NextResponse if rejected, or null if allowed.
 */
export function assertLocalOnlyMutationRequest(
  request: Request,
  options: { requireJson?: boolean } = {}
): NextResponse | null {
  const hostHeader = request.headers.get("host");
  if (!hostHeader || !ALLOWED_LOCAL_HOSTNAMES.has(extractHostname(hostHeader))) {
    return NextResponse.json(
      { error: "Forbidden: non-local Host header." },
      { status: 403 }
    );
  }

  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin") {
    return NextResponse.json(
      { error: "Forbidden: cross-site request blocked." },
      { status: 403 }
    );
  }

  const originOrReferer =
    request.headers.get("origin") ?? request.headers.get("referer");
  if (!originOrReferer || originOrReferer === "null") {
    return NextResponse.json(
      { error: "Forbidden: missing or invalid Origin header." },
      { status: 403 }
    );
  }

  try {
    const parsedUrl = new URL(originOrReferer);
    if (
      (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") ||
      !ALLOWED_LOCAL_HOSTNAMES.has(parsedUrl.hostname.toLowerCase())
    ) {
      return NextResponse.json(
        { error: "Forbidden: non-local Origin." },
        { status: 403 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Forbidden: malformed Origin header." },
      { status: 403 }
    );
  }

  if (options.requireJson) {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json(
        { error: "Unsupported Media Type: application/json required." },
        { status: 415 }
      );
    }
  }

  return null;
}
