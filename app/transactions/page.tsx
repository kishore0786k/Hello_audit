import { redirect } from "next/navigation";
import { TransactionsView } from "@/components/transactions/TransactionsView";
import {
  getAuthenticatedCloudContext,
  isCloudMode,
} from "@/lib/supabase/server";

export default async function TransactionsPage() {
  if (isCloudMode() && !(await getAuthenticatedCloudContext())) {
    redirect("/login");
  }

  return <TransactionsView />;
}
