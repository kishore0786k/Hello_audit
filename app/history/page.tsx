import { redirect } from "next/navigation";
import { HistoryView } from "@/components/history/HistoryView";
import {
  getAuthenticatedCloudContext,
  isCloudMode,
} from "@/lib/supabase/server";

export default async function HistoryPage() {
  if (isCloudMode() && !(await getAuthenticatedCloudContext())) {
    redirect("/login");
  }

  return <HistoryView />;
}
