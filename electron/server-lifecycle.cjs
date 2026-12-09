const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const SHARED_PORT = Number(process.env.SUPPLIER_LEDGER_PORT || 34125);

function getUserDataRoot() {
  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(localAppData, "SupplierLedger");
}

function getSharedDataDir() {
  return path.join(getUserDataRoot(), "data");
}

function getSharedDbPath() {
  return path.join(getSharedDataDir(), "supplier-ledger.db");
}

function getRuntimeDir() {
  return path.join(getUserDataRoot(), "runtime");
}

function getServerStatePath() {
  return path.join(getRuntimeDir(), "server.json");
}

function getLogsDir() {
  return path.join(getUserDataRoot(), "logs");
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readServerState() {
  const statePath = getServerStatePath();
  if (!fs.existsSync(statePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(statePath, "utf8"));
  } catch {
    return null;
  }
}

function writeServerState(state) {
  fs.mkdirSync(getRuntimeDir(), { recursive: true });
  fs.writeFileSync(
    getServerStatePath(),
    JSON.stringify(state, null, 2),
    "utf8"
  );
}

function clearServerState(expectedPid) {
  const statePath = getServerStatePath();
  if (!fs.existsSync(statePath)) return;
  if (expectedPid !== undefined) {
    const current = readServerState();
    if (current && current.pid !== expectedPid) return;
  }
  fs.rmSync(statePath, { force: true });
}

function checkServerHealth(port = SHARED_PORT, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const req = http.get(
      `http://127.0.0.1:${port}/api/ledger`,
      { timeout: timeoutMs },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

function waitForServerHealth(port, timeoutMs, shouldAbort, onEarlyExitPromise) {
  const startedAt = Date.now();

  const pollPromise = new Promise((resolve, reject) => {
    async function attempt() {
      if (shouldAbort && shouldAbort()) {
        reject(new Error("Application closed before server started."));
        return;
      }
      const ok = await checkServerHealth(port, 1200);
      if (ok) {
        resolve();
        return;
      }
      if (Date.now() - startedAt >= timeoutMs) {
        reject(
          new Error(
            `Timed out waiting for local Supplier Ledger server on 127.0.0.1:${port}.`
          )
        );
        return;
      }
      setTimeout(attempt, 250);
    }
    void attempt();
  });

  if (!onEarlyExitPromise) return pollPromise;
  return Promise.race([pollPromise, onEarlyExitPromise]);
}

function stopPidSafely(pid) {
  if (!isPidAlive(pid)) return false;

  if (process.platform === "win32") {
    try {
      execFileSync("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
      });
      return true;
    } catch {
      return false;
    }
  }

  try {
    process.kill(pid, "SIGTERM");
    return true;
  } catch {
    return false;
  }
}

async function ensureSharedServerRunning({
  starter,
  runtimeExePath,
  serverJsPath,
  useElectronAsNode = false,
  shouldAbort,
}) {
  if (!fs.existsSync(serverJsPath)) {
    throw new Error(`Application server bundle not found at:\n${serverJsPath}`);
  }

  fs.mkdirSync(getSharedDataDir(), { recursive: true });
  fs.mkdirSync(getRuntimeDir(), { recursive: true });
  fs.mkdirSync(getLogsDir(), { recursive: true });

  const dbPath = getSharedDbPath();
  const port = SHARED_PORT;

  // 1. Reuse if already healthy on 127.0.0.1:SHARED_PORT
  if (await checkServerHealth(port, 1000)) {
    const existing = readServerState();
    if (starter === "batch" && existing) {
      writeServerState({ ...existing, browserAttached: true });
    }
    return {
      reused: true,
      port,
      pid: existing?.pid ?? null,
      dbPath,
      child: null,
    };
  }

  // 2. Handle stale or in-flight PID file
  const existing = readServerState();
  if (existing && existing.pid) {
    if (isPidAlive(existing.pid)) {
      // Another instance is still booting; wait briefly for it
      try {
        await waitForServerHealth(port, 6000, shouldAbort, null);
        if (starter === "batch") {
          writeServerState({ ...existing, browserAttached: true });
        }
        return {
          reused: true,
          port,
          pid: existing.pid,
          dbPath,
          child: null,
        };
      } catch {
        throw new Error(
          `Port 127.0.0.1:${port} or PID ${existing.pid} appears busy/unresponsive. Run "Stop Supplier Ledger.bat" and try again.`
        );
      }
    } else {
      clearServerState(existing.pid);
    }
  }

  // 3. Start single shared production Next.js standalone server
  const logPath = path.join(getLogsDir(), "server.log");
  const logFd = fs.openSync(logPath, "a");

  const env = {
    ...process.env,
    NODE_ENV: "production",
    HOSTNAME: "127.0.0.1",
    PORT: String(port),
    SUPPLIER_LEDGER_DB_PATH: dbPath,
  };
  if (useElectronAsNode) {
    env.ELECTRON_RUN_AS_NODE = "1";
  } else {
    delete env.ELECTRON_RUN_AS_NODE;
  }

  const isBatch = starter === "batch";
  const child = spawn(runtimeExePath, [serverJsPath], {
    cwd: path.dirname(serverJsPath),
    env,
    detached: isBatch,
    stdio: ["ignore", logFd, logFd],
    windowsHide: true,
  });

  fs.closeSync(logFd);

  if (!child.pid) {
    throw new Error("Failed to launch local Supplier Ledger server process.");
  }

  writeServerState({
    pid: child.pid,
    port,
    startedBy: starter,
    browserAttached: isBatch,
    startedAt: new Date().toISOString(),
    dbPath,
  });

  let earlyExitPromise = null;
  if (!isBatch) {
    earlyExitPromise = new Promise((_, reject) => {
      child.once("exit", (code) => {
        if (!shouldAbort || !shouldAbort()) {
          clearServerState(child.pid);
          reject(
            new Error(
              `Local server exited unexpectedly (code ${code ?? "unknown"}). Check logs at:\n${logPath}`
            )
          );
        }
      });
      child.once("error", (err) => {
        clearServerState(child.pid);
        reject(err);
      });
    });
  } else {
    child.unref();
  }

  await waitForServerHealth(port, 20000, shouldAbort, earlyExitPromise);

  return {
    reused: false,
    port,
    pid: child.pid,
    dbPath,
    child: isBatch ? null : child,
  };
}

module.exports = {
  SHARED_PORT,
  getUserDataRoot,
  getSharedDataDir,
  getSharedDbPath,
  getRuntimeDir,
  getServerStatePath,
  getLogsDir,
  isPidAlive,
  readServerState,
  writeServerState,
  clearServerState,
  checkServerHealth,
  stopPidSafely,
  ensureSharedServerRunning,
};
