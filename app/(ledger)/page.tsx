import { DashboardView } from "@/components/dashboard/DashboardView";
import { DashboardThemeToggle } from "@/components/dashboard/DashboardThemeToggle";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { isCloudMode } from "@/lib/supabase/server";

export default function DashboardPage() {
  const cloudMode = isCloudMode();

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Monitor supplier billing, payments, and current payable position."
        badge={
          <StatusBadge tone="neutral">
            {cloudMode ? "Supabase Cloud" : "Persistent SQLite"}
          </StatusBadge>
        }
        actions={<DashboardThemeToggle />}
      />
      <DashboardView />
    </div>
  );
}
