const {
  checkServerHealth,
  clearServerState,
  isPidAlive,
  readServerState,
  SHARED_PORT,
  stopPidSafely,
} = require("./server-lifecycle.cjs");

async function main() {
  const state = readServerState();

  if (!state || !state.pid) {
    const stillHealthy = await checkServerHealth(SHARED_PORT, 800);
    if (!stillHealthy) {
      console.log("Supplier Ledger server is not currently running.");
      return;
    }
    console.log(
      `Supplier Ledger is responding on 127.0.0.1:${SHARED_PORT}, but no managed PID file was found. No unrelated Node.js processes were terminated.`
    );
    return;
  }

  if (!isPidAlive(state.pid)) {
    clearServerState(state.pid);
    console.log(
      `Cleaned up stale PID file (PID ${state.pid} was no longer running).`
    );
    return;
  }

  const stopped = stopPidSafely(state.pid);
  clearServerState(state.pid);

  if (stopped) {
    console.log(
      `Stopped Supplier Ledger server (PID ${state.pid} on 127.0.0.1:${state.port}).`
    );
  } else {
    console.error(`Failed to stop PID ${state.pid}.`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
