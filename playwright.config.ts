import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

if (!process.env.SUPPLIER_LEDGER_E2E_DB_PATH) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "supplier-ledger-e2e-"));
  process.env.SUPPLIER_LEDGER_E2E_DB_PATH = path.join(dir, "e2e-ledger.db");
}

const e2eDbPath = process.env.SUPPLIER_LEDGER_E2E_DB_PATH;
const PORT = 34129;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `npx next start -H 127.0.0.1 -p ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ...process.env,
      SUPPLIER_LEDGER_DB_PATH: e2eDbPath,
    },
  },
});
