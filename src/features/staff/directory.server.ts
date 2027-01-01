import { cookies } from "next/headers";
import { provider, sessionCookie, staffSession } from "@/server/staff-session";
import type { StaffDirectoryPage } from "./types";

type Access = { status: 401 } | { status: 403 } | { status: 200; token: string; hospitalId: string };

export async function directoryAccess(): Promise<Access> {
  const session = await staffSession();
  if (!session) return { status: 401 };
  if (!session.hospitalId || session.user.user_metadata.role !== "admin") return { status: 403 };
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return { status: 401 };
  return { status: 200, hospitalId: session.hospitalId, token };
}

export async function listStaff(access: Extract<Access, {status: 200}>, page: number): Promise<StaffDirectoryPage> {
  const size = 25;
  const query = new URLSearchParams({
    select: "id,hospital_id,full_name,role,doctor_user_id",
    hospital_id: "eq." + access.hospitalId,
    order: "full_name.asc,id.asc",
    limit: String(size + 1),
    offset: String((page - 1) * size),
  });
  const response = await provider("/rest/v1/doctors?" + query, access.token);
  if (!response.ok) throw new Error("Staff lookup failed");
  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || !rows.every(row => row?.hospital_id === access.hospitalId &&
    typeof row.id === "string" && typeof row.full_name === "string" && typeof row.role === "string" &&
    (row.doctor_user_id === null || typeof row.doctor_user_id === "string"))) throw new Error("Invalid directory response");
  return {
    staff: rows.slice(0, size).map(row => ({
      id: row.id, name: row.full_name, recordedRole: row.role, accountLinked: row.doctor_user_id !== null,
    })),
    nextPage: rows.length > size ? page + 1 : null,
  };
}
