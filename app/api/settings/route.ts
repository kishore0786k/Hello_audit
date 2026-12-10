import { NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/api-auth";
import { updateSettingsRepo } from "@/lib/ledger-repository";
import { updateCloudSettings } from "@/lib/supabase-repository";
import type {
  BusinessSettings,
  DateFormatOption,
  SupplierSettings,
  ThemeOption,
} from "@/types/settings";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const auth = await authorizeApiRequest(request, {
    isMutation: true,
    requireJson: true,
  });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await request.json()) as {
      dateFormat?: DateFormatOption;
      theme?: ThemeOption;
      supplier?: SupplierSettings;
      business?: BusinessSettings;
    };

    if (auth.context.mode === "cloud") {
      const state = await updateCloudSettings(
        auth.context.supabase,
        auth.context.user.id,
        body
      );
      return NextResponse.json({ state });
    }

    const state = updateSettingsRepo(body);
    return NextResponse.json({ state });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update settings.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
