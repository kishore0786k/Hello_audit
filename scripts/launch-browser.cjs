const { spawn } = require("node:child_process");
const path = require("node:path");
const {
  ensureSharedServerRunning,
  getSharedDbPath,
} = require("./server-lifecycle.cjs");

async function main() {
  const appDir = __dirname;
  const serverJsPath = path.join(appDir, "server.js");
  const runtimeExePath = process.execPath;

  const result = await ensureSharedServerRunning({
    starter: "batch",
    runtimeExePath,
    serverJsPath,
    useElectronAsNode: false,
  });

  const url = `http://127.0.0.1:${result.port}/`;
  console.log(
    result.reused
      ? `Reusing running Supplier Ledger server at ${url}`
      : `Started Supplier Ledger server (PID ${result.pid}) at ${url}`
  );
  console.log(`Database: ${getSharedDbPath()}`);

  if (process.platform === "win32") {
    const opener = spawn("cmd.exe", ["/c", "start", "", url], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    opener.unref();
  }
}

main().catch((err) => {
  console.error("");
  console.error("ERROR: Could not start Supplier Ledger.");
  console.error(err instanceof Error ? err.message : String(err));
  console.error("");
  process.exit(1);
});
