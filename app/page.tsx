import { DashboardView } from "@/components/dashboard/DashboardView";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";

export default function DashboardPage() {
  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Monitor supplier billing, payments, and current payable position."
        badge={<StatusBadge tone="neutral">Local Session</StatusBadge>}
      />
      <DashboardView />
    </div>
  );
}
