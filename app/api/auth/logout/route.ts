import { NextResponse } from "next/server";
import { createSupabaseServerClient, isCloudMode } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST() {
  if (!isCloudMode()) {
    return NextResponse.json({ ok: true });
  }
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}
