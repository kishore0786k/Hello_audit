import { redirect } from "next/navigation";
import packageJson from "@/package.json";
import { SettingsView } from "@/components/settings/SettingsView";
import {
  getAuthenticatedCloudContext,
  isCloudMode,
} from "@/lib/supabase/server";

export default async function SettingsPage() {
  if (isCloudMode() && !(await getAuthenticatedCloudContext())) {
    redirect("/login");
  }

  return <SettingsView appVersion={packageJson.version} />;
}
