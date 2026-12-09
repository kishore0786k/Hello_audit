import { NextResponse } from "next/server";
import { assertLocalOnlyMutationRequest } from "@/lib/local-guard";
import { updateSettingsRepo } from "@/lib/ledger-repository";
import type {
  BusinessSettings,
  DateFormatOption,
  SupplierSettings,
  ThemeOption,
} from "@/types/settings";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const blocked = assertLocalOnlyMutationRequest(request, {
    requireJson: true,
  });
  if (blocked) return blocked;

  try {
    const body = (await request.json()) as {
      dateFormat?: DateFormatOption;
      theme?: ThemeOption;
      supplier?: SupplierSettings;
      business?: BusinessSettings;
    };
    const state = updateSettingsRepo(body);
    return NextResponse.json({ state });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update settings.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
