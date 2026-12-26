import { redirect } from "next/navigation";
import { canAccessRoute, normalizeRole } from "@/lib/roles";
import { staffSession } from "./staff-session";
export async function WorkspaceGate({ path, children }: { path: string; children: React.ReactNode }) {
  const session = await staffSession();
  if (!session) redirect("/login");
  if (!session.hospitalId) return <p>Hospital assignment pending</p>;
  if (!canAccessRoute(normalizeRole(session.user.user_metadata.role), path)) redirect("/dashboard");
  return children;
}
