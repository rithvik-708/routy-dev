import type { Metadata } from "next";
import { Placeholder } from "@/components/app/Placeholder";
import { requireAdmin } from "@/server/access";

export const metadata: Metadata = { title: "Admin" };

/** ROUTY_ADMIN_EMAILS only; everyone else gets 404 (2.3). Content arrives in DB-10. */
export default async function AdminPage() {
  await requireAdmin();
  return <Placeholder title="Admin" milestone="DB-10" />;
}
