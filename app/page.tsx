import { redirect } from "next/navigation";
import { DashboardView } from "@/components/dashboard/DashboardView";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  getAuthenticatedCloudContext,
  isCloudMode,
} from "@/lib/supabase/server";

export default async function DashboardPage() {
  const cloudMode = isCloudMode();
  if (cloudMode && !(await getAuthenticatedCloudContext())) {
    redirect("/login");
  }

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
      />
      <DashboardView />
    </div>
  );
}
