import { DashboardView } from "@/components/dashboard/DashboardView";
import { DashboardSyncStatus } from "@/components/dashboard/DashboardSyncStatus";
import { DashboardThemeToggle } from "@/components/dashboard/DashboardThemeToggle";
import { PageHeader } from "@/components/layout/PageHeader";

export default function DashboardPage() {
  return (
    <div>
      <PageHeader
        breadcrumb="Overview"
        title="Dashboard"
        subtitle="Monitor supplier billing, payments, and current payable position."
        badge={<DashboardSyncStatus />}
        actions={<DashboardThemeToggle />}
      />
      <DashboardView />
    </div>
  );
}
