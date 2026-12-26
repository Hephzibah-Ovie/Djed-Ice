import { cookies } from "next/headers";
import { provider, sessionCookie, staffSession } from "@/server/staff-session";

const pageSize = 25;
const json = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
  try {
    const staff = await staffSession();
    if (!staff) return json({ error: "Sign in required." }, 401);
    if (!staff.hospitalId) return json({ error: "Hospital assignment required." }, 403);
    const params = new URL(request.url).searchParams;
    const rawPage = params.get("page") ?? "1";
    if ([...params.keys()].some(k => k !== "page") || params.getAll("page").length > 1 ||
        !/^[1-9]\d{0,5}$/.test(rawPage)) return json({ error: "Invalid directory page." }, 400);
    const page = Number(rawPage);
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token) return json({ error: "Sign in required." }, 401);

    // Both references must resolve inside the verified hospital under the caller's RLS.
    const query = new URLSearchParams({
      select: "id,appointment_date,status,priority,patients!inner(hospital_id),doctors!inner(hospital_id)",
      "patients.hospital_id": "eq." + staff.hospitalId, "doctors.hospital_id": "eq." + staff.hospitalId,
      order: "appointment_date.asc.nullslast,id.asc", offset: String((page - 1) * pageSize), limit: String(pageSize + 1),
    });
    const upstream = await provider("/rest/v1/appointments?" + query, token);
    if (!upstream.ok) return json({ error: "Appointment directory unavailable." }, 503);
    const rows: unknown = await upstream.json();
    if (!Array.isArray(rows) || !rows.every(row => row?.patients?.hospital_id === staff.hospitalId &&
        row?.doctors?.hospital_id === staff.hospitalId && typeof row.id === "string" &&
        typeof row.status === "string" && typeof row.priority === "string" &&
        (row.appointment_date === null || typeof row.appointment_date === "string")))
      return json({ error: "Appointment directory unavailable." }, 503);
    return json({ appointments: rows.slice(0,pageSize).map(row => ({
      id: row.id, date: row.appointment_date, status: row.status, priority: row.priority,
    })), nextPage: rows.length > pageSize ? page + 1 : null }, 200);
  } catch { return json({ error: "Appointment directory unavailable." }, 503); }
}
