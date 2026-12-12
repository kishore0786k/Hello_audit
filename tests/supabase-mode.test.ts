import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isCloudMode } from "@/lib/supabase/server";

const ENV_KEYS = [
  "SUPPLIER_LEDGER_STORAGE",
  "SUPPLIER_LEDGER_DB_PATH",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
] as const;

const originalEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
);

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("storage provider selection", () => {
  it("selects authenticated Supabase when configured even with an Electron SQLite path", () => {
    process.env.SUPPLIER_LEDGER_DB_PATH = "C:\\UserData\\supplier-ledger.db";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://ledger.example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable-test-key";

    expect(isCloudMode()).toBe(true);
  });

  it("preserves an explicit SQLite selection when cloud settings are present", () => {
    process.env.SUPPLIER_LEDGER_STORAGE = "sqlite";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://ledger.example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable-test-key";

    expect(isCloudMode()).toBe(false);
  });

  it("uses local SQLite when cloud settings are not configured", () => {
    process.env.SUPPLIER_LEDGER_DB_PATH = "C:\\UserData\\supplier-ledger.db";

    expect(isCloudMode()).toBe(false);
  });
});
