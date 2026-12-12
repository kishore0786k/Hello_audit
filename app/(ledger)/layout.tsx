import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { isCloudMode, getAuthenticatedCloudContext } from "@/lib/supabase/server";

export default async function LedgerLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (isCloudMode() && !(await getAuthenticatedCloudContext())) {
    redirect("/login");
  }

  return children;
}
