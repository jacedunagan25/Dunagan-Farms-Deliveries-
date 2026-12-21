import { pageIsAdmin } from "@/lib/admin-auth";
import { AdminDashboard } from "@/components/AdminDashboard";
import { AdminLogin } from "@/components/AdminLogin";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const authed = await pageIsAdmin();
  return authed ? <AdminDashboard /> : <AdminLogin />;
}
