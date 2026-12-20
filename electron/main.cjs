const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  safeStorage,
  shell,
} = require("electron");
const { autoUpdater } = require("electron-updater");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { clientId: GOOGLE_CLIENT_ID } = require("./google-drive-config.cjs");
const {
  buildGoogleDriveAuthorizationUrl,
  createCodeChallenge,
  isGoogleDriveClientIdConfigured,
} = require("./google-drive-oauth.cjs");
const {
  clearServerState,
  ensureSharedServerRunning,
  getUserDataRoot,
  readServerState,
  SHARED_PORT,
  stopPidSafely,
} = require("./server-lifecycle.cjs");

let mainWindow = null;
let ownedServerPid = null;
let activeServerPort = SHARED_PORT;
let isQuitting = false;
let updateCheckInFlight = null;
let updateCheckTimer = null;
let updateState = { status: "idle" };

const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

function publishUpdateState(nextState) {
  updateState = { ...nextState };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("supplier-ledger:update:status", updateState);
  }
  return { ...updateState };
}

function configureAutoUpdater() {
  if (!app.isPackaged || process.platform !== "win32") return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on("checking-for-update", () => {
    publishUpdateState({ status: "checking" });
  });
  autoUpdater.on("update-available", (info) => {
    publishUpdateState({ status: "available", version: info.version });
  });
  autoUpdater.on("update-not-available", () => {
    publishUpdateState({ status: "current" });
  });
  autoUpdater.on("download-progress", (progress) => {
    publishUpdateState({
      status: "downloading",
      version: updateState.version,
      percent: Math.max(0, Math.min(100, Math.round(progress.percent))),
    });
  });
  autoUpdater.on("update-downloaded", (info) => {
    publishUpdateState({ status: "downloaded", version: info.version });
  });
  autoUpdater.on("error", (error) => {
    publishUpdateState({
      status: "error",
      version: updateState.version,
      message: error instanceof Error ? error.message : "Update failed.",
    });
  });

  updateCheckTimer = setInterval(() => {
    void checkForAppUpdates();
  }, UPDATE_CHECK_INTERVAL_MS);
  updateCheckTimer.unref?.();
}

async function checkForAppUpdates() {
  if (!app.isPackaged || process.platform !== "win32") {
    return publishUpdateState({ status: "unsupported" });
  }
  if (["downloading", "downloaded"].includes(updateState.status)) {
    return { ...updateState };
  }
  if (updateCheckInFlight) return updateCheckInFlight;

  updateCheckInFlight = (async () => {
    publishUpdateState({ status: "checking" });
    try {
      await autoUpdater.checkForUpdates();
    } catch (error) {
      publishUpdateState({
        status: "error",
        version: updateState.version,
        message: error instanceof Error ? error.message : "Update check failed.",
      });
    }
    return { ...updateState };
  })();

  try {
    return await updateCheckInFlight;
  } finally {
    updateCheckInFlight = null;
  }
}

async function downloadAppUpdate() {
  if (updateState.status !== "available") {
    throw new Error("There is no available update to download.");
  }
  try {
    await autoUpdater.downloadUpdate();
    return { ...updateState };
  } catch (error) {
    return publishUpdateState({
      status: "error",
      version: updateState.version,
      message: error instanceof Error ? error.message : "Update download failed.",
    });
  }
}

function installAppUpdate() {
  if (updateState.status !== "downloaded") {
    throw new Error("The update has not finished downloading.");
  }
  autoUpdater.quitAndInstall(false, true);
  return { ...updateState };
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function getStandaloneServerPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "app-standalone", "server.js");
  }
  return path.join(__dirname, "..", ".next", "standalone", "server.js");
}

function isExpectedLoginRedirectAbort(error, appUrl, currentUrl) {
  const message = error instanceof Error ? error.message : String(error);
  const wasAborted =
    error?.errno === -3 ||
    error?.code === "ERR_ABORTED" ||
    /ERR_ABORTED(?:\s*\(-3\))?/i.test(message);
  if (!wasAborted) return false;

  const failedUrl = message.match(/loading ['"]([^'"]+)['"]/i)?.[1] ?? currentUrl;
  try {
    const appOrigin = new URL(appUrl).origin;
    const destination = new URL(failedUrl);
    return destination.origin === appOrigin && destination.pathname === "/login";
  } catch {
    return false;
  }
}

function maybeStopOwnedServer() {
  if (!ownedServerPid) return;

  // Preserve the shared server if the batch browser launcher also attached to it
  const currentState = readServerState();
  if (currentState && currentState.browserAttached) {
    ownedServerPid = null;
    return;
  }

  stopPidSafely(ownedServerPid);
  clearServerState(ownedServerPid);
  ownedServerPid = null;
}

function getGoogleTokenStorePath() {
  return path.join(getUserDataRoot(), "auth", "google-drive.bin");
}

function readStoredGoogleAuth() {
  const filePath = getGoogleTokenStorePath();
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath);
    const jsonText = safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(raw)
      : raw.toString("utf8");
    return JSON.parse(jsonText);
  } catch {
    return null;
  }
}

function writeStoredGoogleAuth(payload) {
  const filePath = getGoogleTokenStorePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const jsonText = JSON.stringify(payload);
  const data = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(jsonText)
    : Buffer.from(jsonText, "utf8");
  fs.writeFileSync(filePath, data);
}

function clearStoredGoogleAuth() {
  const filePath = getGoogleTokenStorePath();
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { force: true });
  }
}

async function refreshGoogleAccessToken(stored) {
  if (!isGoogleDriveClientIdConfigured(GOOGLE_CLIENT_ID)) {
    throw new Error("Google Drive OAuth client ID is not configured.");
  }
  if (!stored || !stored.refreshToken) {
    throw new Error("Google Drive account is not connected.");
  }

  const body = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    refresh_token: stored.refreshToken,
    grant_type: "refresh_token",
  });

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const tokenData = await tokenRes.json().catch(() => null);
  if (!tokenRes.ok || !tokenData?.access_token) {
    throw new Error(
      tokenData?.error_description ||
        tokenData?.error ||
        "Google Drive authorization expired. Please reconnect your Google account."
    );
  }

  writeStoredGoogleAuth({
    ...stored,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || stored.refreshToken,
    expiresAt: Date.now() + (Number(tokenData.expires_in) || 3600) * 1000,
  });

  return tokenData.access_token;
}

function registerIpcHandlers() {
  ipcMain.handle("supplier-ledger:update:get-status", async () => ({ ...updateState }));
  ipcMain.handle("supplier-ledger:update:check", checkForAppUpdates);
  ipcMain.handle("supplier-ledger:update:download", downloadAppUpdate);
  ipcMain.handle("supplier-ledger:update:install", installAppUpdate);

  ipcMain.handle(
    "supplier-ledger:export-pdf",
    async (_event, { html, filename }) => {
      if (typeof html !== "string" || !html.trim()) {
        throw new Error("Empty HTML content for PDF export.");
      }

      const defaultName =
        typeof filename === "string" && filename.trim()
          ? filename.trim()
          : "SupplierLedger_Report.pdf";

      const saveResult = await dialog.showSaveDialog(mainWindow || undefined, {
        title: "Save Supplier Ledger PDF Report",
        defaultPath: path.join(app.getPath("documents"), defaultName),
        filters: [{ name: "PDF Documents", extensions: ["pdf"] }],
      });

      if (saveResult.canceled || !saveResult.filePath) {
        return { canceled: true };
      }

      const printWindow = new BrowserWindow({
        show: false,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });

      try {
        await printWindow.loadURL(
          `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
        );
        const pdfBuffer = await printWindow.webContents.printToPDF({
          printBackground: true,
          margins: { marginType: "default" },
        });
        fs.writeFileSync(saveResult.filePath, pdfBuffer);
        return {
          canceled: false,
          filename: path.basename(saveResult.filePath),
        };
      } finally {
        if (!printWindow.isDestroyed()) {
          printWindow.destroy();
        }
      }
    }
  );

  ipcMain.handle("supplier-ledger:google-drive:get-account", async () => {
    const configured = isGoogleDriveClientIdConfigured(GOOGLE_CLIENT_ID);
    const stored = readStoredGoogleAuth();
    return {
      configured,
      email: stored?.email ?? null,
    };
  });

  ipcMain.handle("supplier-ledger:google-drive:connect", async () => {
    if (!isGoogleDriveClientIdConfigured(GOOGLE_CLIENT_ID)) {
      throw new Error(
        "Google Drive OAuth client ID is not configured. Set SUPPLIER_LEDGER_GOOGLE_CLIENT_ID or update electron/google-drive-config.cjs."
      );
    }

    const codeVerifier = crypto.randomBytes(48).toString("base64url");
    const codeChallenge = createCodeChallenge(codeVerifier);
    const state = crypto.randomBytes(24).toString("base64url");

    const authCode = await new Promise((resolve, reject) => {
      let settled = false;
      const server = http.createServer((req, res) => {
        if (settled) {
          res.writeHead(200);
          res.end();
          return;
        }
        try {
          const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
          if (reqUrl.pathname !== "/oauth2/callback") {
            res.writeHead(404);
            res.end("Not found");
            return;
          }

          const errorParam = reqUrl.searchParams.get("error");
          const codeParam = reqUrl.searchParams.get("code");
          const stateParam = reqUrl.searchParams.get("state");

          if (errorParam) {
            settled = true;
            res.writeHead(400, { "Content-Type": "text/html" });
            res.end(
              "<h2>Google Drive connection canceled</h2><p>You may close this window.</p>"
            );
            server.close();
            reject(new Error(`Google authorization failed: ${errorParam}`));
            return;
          }

          if (!codeParam || stateParam !== state) {
            settled = true;
            res.writeHead(400, { "Content-Type": "text/html" });
            res.end(
              "<h2>Invalid authorization state</h2><p>Please try connecting again from Supplier Ledger.</p>"
            );
            server.close();
            reject(new Error("Invalid Google OAuth state."));
            return;
          }

          settled = true;
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end(
            "<h2>Google Drive Connected</h2><p>You can close this browser tab and return to Supplier Ledger.</p>"
          );
          server.close();
          resolve(codeParam);
        } catch (err) {
          settled = true;
          server.close();
          reject(err);
        }
      });

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          server.close();
          reject(new Error("Timed out waiting for Google sign-in."));
        }
      }, 120000);

      server.on("close", () => clearTimeout(timer));
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        const redirectUri = `http://127.0.0.1:${addr.port}/oauth2/callback`;
        const authUrl = buildGoogleDriveAuthorizationUrl({
          clientId: GOOGLE_CLIENT_ID,
          redirectUri,
          state,
          codeChallenge,
        });
        server._redirectUri = redirectUri;
        void shell.openExternal(authUrl);
      });

      server.on("error", (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });

      // Attach redirectUri getter for token exchange below
      registerIpcHandlers._lastServer = server;
    });

    const redirectUri = registerIpcHandlers._lastServer?._redirectUri;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        code: authCode,
        code_verifier: codeVerifier,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }).toString(),
    });

    const tokenData = await tokenRes.json().catch(() => null);
    if (!tokenRes.ok || !tokenData?.access_token) {
      throw new Error(
        tokenData?.error_description ||
          tokenData?.error ||
          "Failed to exchange Google authorization code."
      );
    }

    const userRes = await fetch(
      "https://www.googleapis.com/oauth2/v2/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );
    const userData = await userRes.json().catch(() => null);
    const email = userData?.email || "Connected Google Account";

    writeStoredGoogleAuth({
      email,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || null,
      expiresAt: Date.now() + (Number(tokenData.expires_in) || 3600) * 1000,
    });

    return { configured: true, email };
  });

  ipcMain.handle("supplier-ledger:google-drive:disconnect", async () => {
    const stored = readStoredGoogleAuth();
    clearStoredGoogleAuth();
    if (stored?.accessToken) {
      void fetch(
        `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(stored.accessToken)}`,
        { method: "POST" }
      ).catch(() => {});
    }
    return { disconnected: true };
  });

  ipcMain.handle("supplier-ledger:google-drive:backup", async () => {
    const stored = readStoredGoogleAuth();
    if (!stored) {
      throw new Error("Connect a Google Drive account before backing up.");
    }

    const accessToken = await refreshGoogleAccessToken(stored);

    const zipRes = await fetch(
      `http://127.0.0.1:${activeServerPort}/api/backups/download`
    );
    if (!zipRes.ok) {
      throw new Error("Failed to generate local backup ZIP for Google Drive.");
    }

    const disposition = zipRes.headers.get("content-disposition") || "";
    const match = /filename="([^"]+)"/.exec(disposition);
    const filename = match?.[1] || `supplier-ledger-backup-${Date.now()}.zip`;
    const zipBuffer = Buffer.from(await zipRes.arrayBuffer());

    const boundary = `supplier-ledger-${crypto.randomBytes(8).toString("hex")}`;
    const metadataPart = JSON.stringify({
      name: filename,
      mimeType: "application/zip",
    });

    const multipartBody = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataPart}\r\n`
      ),
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/zip\r\n\r\n`
      ),
      zipBuffer,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const uploadRes = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );

    const uploadData = await uploadRes.json().catch(() => null);
    if (!uploadRes.ok || !uploadData?.id) {
      throw new Error(
        uploadData?.error?.message || "Failed to upload backup to Google Drive."
      );
    }

    return {
      filename: uploadData.name || filename,
      webViewLink: uploadData.webViewLink || null,
    };
  });
}

async function startDesktopApp() {
  const serverJsPath = getStandaloneServerPath();
  const result = await ensureSharedServerRunning({
    starter: "electron",
    runtimeExePath: process.execPath,
    serverJsPath,
    useElectronAsNode: true,
    shouldAbort: () => isQuitting,
  });

  activeServerPort = result.port;
  if (!result.reused && result.pid) {
    ownedServerPid = result.pid;
  }

  const iconPath = path.join(__dirname, "..", "build", "icon.ico");
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    title: "Supplier Ledger",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`http://127.0.0.1:${result.port}`)) {
      return { action: "allow" };
    }
    void shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  const appUrl = `http://127.0.0.1:${result.port}/`;
  try {
    await mainWindow.loadURL(appUrl);
  } catch (error) {
    const currentUrl =
      mainWindow && !mainWindow.isDestroyed()
        ? mainWindow.webContents.getURL()
        : "";
    // In cloud mode the ledger layout redirects unauthenticated users to /login.
    // Chromium may abort the initial navigation while following that redirect;
    // load the local login page directly instead of treating it as server failure.
    if (
      !mainWindow ||
      mainWindow.isDestroyed() ||
      !isExpectedLoginRedirectAbort(
        error,
        appUrl,
        currentUrl
      )
    ) {
      throw error;
    }
    await mainWindow.loadURL(new URL("/login", appUrl).toString());
  }
  if (app.isPackaged && process.platform === "win32") {
    setTimeout(() => void checkForAppUpdates(), 2500).unref?.();
  }
}

if (gotTheLock) {
  app.whenReady().then(async () => {
    try {
      registerIpcHandlers();
      configureAutoUpdater();
      await startDesktopApp();
    } catch (error) {
      maybeStopOwnedServer();
      const message =
        error instanceof Error
          ? error.message
          : "Unknown startup error occurred.";
      dialog.showErrorBox(
        "Supplier Ledger — Startup Error",
        `Supplier Ledger could not start its local database and server.\n\nDetails:\n${message}`
      );
      app.quit();
    }
  });

  app.on("before-quit", () => {
    isQuitting = true;
    if (updateCheckTimer) clearInterval(updateCheckTimer);
    maybeStopOwnedServer();
  });

  app.on("window-all-closed", () => {
    isQuitting = true;
    if (updateCheckTimer) clearInterval(updateCheckTimer);
    maybeStopOwnedServer();
    app.quit();
  });
}
