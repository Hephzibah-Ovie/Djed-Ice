import { redirect } from "next/navigation";
import { directoryAccess } from "@/features/staff/directory.server";
import { StaffDirectory } from "./staff-directory";

export default async function StaffDirectoryPage() {
  const access = await directoryAccess();
  if (access.status === 401) redirect("/login");
  if (access.status !== 200) redirect("/settings");
  return <StaffDirectory />;
}
