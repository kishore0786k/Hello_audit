import packageJson from "@/package.json";
import {
  getWindowsInstallerDownloadUrl,
  WINDOWS_RELEASES_PAGE_URL,
} from "@/lib/electron-download";

export const dynamic = "force-dynamic";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function renderDownloadPage(installerUrl: string | null): string {
  const version = escapeHtml(packageJson.version);
  const downloadAction = installerUrl
    ? `<a class="button button-primary" href="${escapeHtml(installerUrl)}">Download for Windows</a><p class="helper">Installer hosted on GitHub Releases.</p>`
    : `<a class="button button-secondary" href="${WINDOWS_RELEASES_PAGE_URL}">View Windows releases</a><p class="helper" role="status">No public Windows installer is configured yet. Check GitHub Releases for a published setup file, or use the browser app for now.</p>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <title>Download Supplier Ledger</title>
    <style>
      :root { color-scheme: light; --canvas:#f6f7f2; --sidebar:#edf1e9; --surface:#fff; --surface-muted:#f0f3ed; --surface-subtle:#eaf1e8; --ink:#202c25; --muted:#53635a; --subtle:#718078; --line:#e2e8df; --forest:#245c46; --forest-deep:#183d30; --forest-hover:#1d4d3a; --sage:#dce8dc; --gold:#c5a66a; }
      * { box-sizing:border-box; }
      body { margin:0; min-height:100vh; background:var(--canvas); color:var(--ink); font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; }
      a { color:inherit; }
      .shell { width:min(100% - 32px, 1040px); margin:0 auto; padding:28px 0 48px; }
      .brand { display:flex; align-items:center; gap:12px; color:var(--ink); text-decoration:none; font-weight:700; }
      .brand-mark { display:grid; width:40px; height:40px; place-items:center; border-radius:11px; background:var(--forest-deep); color:var(--gold); font-size:13px; letter-spacing:.04em; }
      .eyebrow { margin:0 0 9px; color:var(--forest); font-size:12px; font-weight:700; letter-spacing:.1em; text-transform:uppercase; }
      .hero { max-width:720px; margin:66px auto 34px; text-align:center; }
      h1 { margin:0; font-size:clamp(30px,5vw,46px); letter-spacing:-.04em; line-height:1.08; }
      .intro { max-width:590px; margin:16px auto 0; color:var(--muted); font-size:16px; line-height:1.65; }
      .choices { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:18px; }
      .card { display:flex; min-height:300px; flex-direction:column; align-items:flex-start; padding:25px; border:1px solid var(--line); border-radius:16px; background:var(--surface); box-shadow:0 1px 2px rgba(30,50,38,.04),0 8px 24px rgba(30,50,38,.03); }
      .icon { display:grid; width:44px; height:44px; place-items:center; border:1px solid var(--line); border-radius:12px; background:var(--surface-subtle); color:var(--forest); }
      .icon svg { width:21px; height:21px; }
      h2 { margin:21px 0 8px; font-size:20px; letter-spacing:-.02em; }
      .copy { margin:0; color:var(--muted); font-size:14px; line-height:1.65; }
      .details { display:flex; flex-wrap:wrap; gap:8px; margin:16px 0 21px; }
      .pill { padding:6px 9px; border:1px solid var(--line); border-radius:999px; color:var(--muted); font-size:11px; font-weight:600; }
      .button { display:inline-flex; min-height:42px; align-items:center; justify-content:center; margin-top:auto; padding:0 16px; border:1px solid transparent; border-radius:8px; font:inherit; font-size:13px; font-weight:650; text-decoration:none; }
      .button-primary { background:var(--forest); color:#fff; }
      .button-primary:hover { background:var(--forest-hover); }
      .button-secondary { border-color:var(--line); background:var(--surface); color:var(--ink); }
      .button-secondary:hover { background:var(--surface-muted); }
      .button-disabled { background:var(--surface-muted); color:var(--subtle); cursor:not-allowed; }
      .helper { margin:10px 0 0; color:var(--subtle); font-size:12px; line-height:1.5; }
      .footer { margin:23px 0 0; color:var(--subtle); font-size:12px; text-align:center; }
      :focus-visible { outline:3px solid var(--forest); outline-offset:3px; }
      @media (max-width:640px) { .shell { width:min(100% - 24px, 1040px); padding-top:18px; } .hero { margin:48px auto 25px; text-align:left; } .intro { margin-left:0; font-size:14px; } .choices { grid-template-columns:1fr; } .card { min-height:260px; padding:21px; } }
      @media (prefers-color-scheme:dark) { :root { color-scheme:dark; --canvas:#101813; --sidebar:#142019; --surface:#1b2920; --surface-muted:#202f25; --surface-subtle:#24372b; --ink:#f0f4ef; --muted:#a3b3a6; --subtle:#78887c; --line:#304438; --forest:#79b995; --forest-deep:#3c7455; --forest-hover:#8bc6a4; --sage:#304638; --gold:#d1b477; } .button-primary { color:#101813; } .button-secondary { background:var(--surface); color:var(--ink); } .button-secondary:hover { background:var(--surface-muted); } .button-disabled { background:var(--surface-muted); color:var(--subtle); } }
    </style>
  </head>
  <body>
    <main class="shell">
      <a class="brand" href="/" aria-label="Supplier Ledger browser application">
        <span class="brand-mark" aria-hidden="true">SL</span>
        <span>Supplier Ledger</span>
      </a>
      <section class="hero" aria-labelledby="page-title">
        <p class="eyebrow">Two ways to work</p>
        <h1 id="page-title">Choose your Supplier Ledger app</h1>
        <p class="intro">Use the browser application for quick access, or install the Windows desktop application for a dedicated workspace.</p>
      </section>
      <section class="choices" aria-label="Application options">
        <article class="card">
          <span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg></span>
          <h2>Browser application</h2>
          <p class="copy">Open Supplier Ledger in your browser. Nothing to install; your browser remains a separate way to access the application.</p>
          <a class="button button-secondary" href="/">Open browser app</a>
        </article>
        <article class="card">
          <span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 5.5h16v11H4zM2.5 20h19M9 16.5l-.8 3.5m6.6-3.5.8 3.5"/><path d="M12 8v5m-2-2 2 2 2-2"/></svg></span>
          <h2>Windows desktop app</h2>
          <p class="copy">Install the dedicated Windows version. The setup package is built for 64-bit Windows 10 or later.</p>
          <div class="details" aria-label="Desktop app details"><span class="pill">Version v${version}</span><span class="pill">Windows 10 or later</span><span class="pill">64-bit x64</span></div>
          ${downloadAction}
        </article>
      </section>
      <p class="footer">When published, Windows downloads use versioned GitHub Release assets.</p>
    </main>
  </body>
</html>`;
}

export async function GET(): Promise<Response> {
  const installerUrl = getWindowsInstallerDownloadUrl(
    process.env.ELECTRON_DOWNLOAD_URL
  );

  return new Response(renderDownloadPage(installerUrl), {
    headers: {
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
