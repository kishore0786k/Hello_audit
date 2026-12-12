import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedCloudContext: vi.fn(),
  isCloudMode: vi.fn(),
}));

import { authorizeApiRequest } from "@/lib/api-auth";
import {
  getAuthenticatedCloudContext,
  isCloudMode,
} from "@/lib/supabase/server";

describe("cloud API authorization", () => {
  beforeEach(() => {
    vi.mocked(isCloudMode).mockReturnValue(true);
    vi.mocked(getAuthenticatedCloudContext).mockReset();
  });

  it("denies cloud requests when there is no authenticated Supabase owner", async () => {
    vi.mocked(getAuthenticatedCloudContext).mockResolvedValue(null);

    const result = await authorizeApiRequest(
      new Request("http://127.0.0.1:34125/api/ledger")
    );

    expect("errorResponse" in result).toBe(true);
    if ("errorResponse" in result) {
      expect(result.errorResponse.status).toBe(401);
      expect(await result.errorResponse.json()).toEqual({
        error: "Authentication required.",
      });
    }
  });

  it("passes only the authenticated Supabase user context to cloud routes", async () => {
    const cloudContext = {
      supabase: {} as SupabaseClient,
      user: { id: "owner-user-id" } as User,
    };
    vi.mocked(getAuthenticatedCloudContext).mockResolvedValue(cloudContext);

    const result = await authorizeApiRequest(
      new Request("http://127.0.0.1:34125/api/ledger")
    );

    expect(result).toEqual({
      context: { mode: "cloud", ...cloudContext },
    });
  });
});
