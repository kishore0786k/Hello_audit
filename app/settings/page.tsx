import packageJson from "@/package.json";
import { SettingsView } from "@/components/settings/SettingsView";

export default function SettingsPage() {
  return <SettingsView appVersion={packageJson.version} />;
}
