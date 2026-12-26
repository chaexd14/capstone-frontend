import React from "react";
import { redirect } from "next/navigation";
import { RecruiterProvider } from "@/context/RecruiterContext";
import { getServerAdminUser } from "@/lib/server/admin-auth";
import { AdminLayoutClient } from "./AdminLayoutClient";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const auth = await getServerAdminUser();

  if (auth.status === "unauthenticated") {
    redirect("/recruiter/login?next=/admin");
  }
  if (auth.status === "forbidden") {
    redirect("/careers?error=recruiter_only");
  }

  return (
    <RecruiterProvider initialUser={auth.status === "authenticated" ? auth.user : null}>
      <AdminLayoutClient>{children}</AdminLayoutClient>
    </RecruiterProvider>
  );
}
