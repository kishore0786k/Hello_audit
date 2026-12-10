import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { assertLocalOnlyMutationRequest } from "@/lib/local-guard";
import {
  getAuthenticatedCloudContext,
  isCloudMode,
} from "@/lib/supabase/server";

export type ApiRequestContext =
  | { mode: "local" }
  | { mode: "cloud"; supabase: SupabaseClient; user: User };

/**
 * Authorizes an API request for either:
 * - Cloud mode (Vercel/Web): requires an authenticated Supabase user session.
 * - Local mode (Electron/SQLite): requires local-only Host/Origin headers on mutations.
 */
export async function authorizeApiRequest(
  request: Request,
  options: { isMutation?: boolean; requireJson?: boolean } = {}
): Promise<{ context: ApiRequestContext } | { errorResponse: NextResponse }> {
  if (isCloudMode()) {
    const cloud = await getAuthenticatedCloudContext();
    if (!cloud) {
      return {
        errorResponse: NextResponse.json(
          { error: "Authentication required." },
          { status: 401 }
        ),
      };
    }
    return {
      context: { mode: "cloud", supabase: cloud.supabase, user: cloud.user },
    };
  }

  if (options.isMutation) {
    const blocked = assertLocalOnlyMutationRequest(request, {
      requireJson: options.requireJson,
    });
    if (blocked) {
      return { errorResponse: blocked };
    }
  }

  return { context: { mode: "local" } };
}
