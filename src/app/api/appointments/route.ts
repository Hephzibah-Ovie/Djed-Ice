import { cookies } from "next/headers";
import { provider, sessionCookie, staffSession } from "@/server/staff-session";

const pageSize = 25;
const json = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

type Booking = { patientId: string; doctorId: string; date: string; visitReason: string; priority: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function validBooking(value: unknown): value is Booking {
  if (!value || typeof value !== "object") return false;
  const b = value as Partial<Booking>;
  return Object.keys(b).every(k => ["patientId","doctorId","date","visitReason","priority"].includes(k)) &&
    typeof b.patientId === "string" && uuid.test(b.patientId) &&
    typeof b.doctorId === "string" && uuid.test(b.doctorId) &&
    typeof b.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.date) &&
    Number.isFinite(Date.parse(b.date)) && new Date(b.date).toISOString().slice(0,10) === b.date &&
    typeof b.visitReason === "string" && !!b.visitReason.trim() && b.visitReason.length <= 1000 &&
    typeof b.priority === "string" && ["Routine","Urgent","Emergency"].includes(b.priority);
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({error:"Invalid origin."},403);
  try {
    const staff = await staffSession();
    if (!staff) return json({error:"Sign in required."},401);
    const role = staff.user.user_metadata.role;
    if (!staff.hospitalId || !role || !["admin","doctor","receptionist"].includes(role))
      return json({error:"Booking not permitted."},403);
    const b: unknown = await request.json().catch(() => null);
    if (!validBooking(b)) return json({error:"Invalid booking details."},400);
    if (role === "receptionist" && b.priority !== "Routine") return json({error:"Routine bookings only."},403);
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token) return json({error:"Sign in required."},401);
    async function visible(table: "patients" | "doctors", id: string) {
      const params = new URLSearchParams({select:"id",id:"eq."+id,hospital_id:"eq."+staff!.hospitalId});
      if (table === "doctors" && role !== "admin") params.set("doctor_user_id","eq."+staff!.user.id);
      const res = await provider("/rest/v1/"+table+"?"+params,token);
      if (!res.ok) throw new Error("Lookup failed");
      const rows = await res.json();
      return Array.isArray(rows) && rows.length === 1 && rows[0]?.id === id;
    }
    const refs = await Promise.all([visible("patients",b.patientId),visible("doctors",b.doctorId)]);
    if (!refs.every(Boolean)) return json({error:"Booking not permitted."},403);
    // RLS checks both relationships again during the insert under the caller's token.
    const saved = await provider("/rest/v1/appointments",token,{patient_id:b.patientId,doctor_id:b.doctorId,
      appointment_date:b.date,visit_reason:b.visitReason.trim(),priority:b.priority,status:"Pending"});
    if (!saved.ok) return json({error:"Booking was not accepted."},saved.status === 403 ? 403 : saved.status === 409 ? 409 : 503);
    return json({created:true},201);
  } catch { return json({error:"Booking unavailable."},503); }
}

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
      select: "id,appointment_date,status,priority,patients!inner(hospital_id,full_name),doctors!inner(hospital_id,full_name)",
      "patients.hospital_id": "eq." + staff.hospitalId, "doctors.hospital_id": "eq." + staff.hospitalId,
      order: "appointment_date.asc.nullslast,id.asc", offset: String((page - 1) * pageSize), limit: String(pageSize + 1),
    });
    const upstream = await provider("/rest/v1/appointments?" + query, token);
    if (!upstream.ok) return json({ error: "Appointment directory unavailable." }, 503);
    const rows: unknown = await upstream.json();
    if (!Array.isArray(rows) || !rows.every(row => row?.patients?.hospital_id === staff.hospitalId &&
        row?.doctors?.hospital_id === staff.hospitalId && typeof row.id === "string" &&
        typeof row.patients.full_name === "string" && typeof row.doctors.full_name === "string" &&
        typeof row.status === "string" && typeof row.priority === "string" &&
        (row.appointment_date === null || typeof row.appointment_date === "string")))
      return json({ error: "Appointment directory unavailable." }, 503);
    return json({ appointments: rows.slice(0,pageSize).map(row => ({
      id: row.id, date: row.appointment_date, status: row.status, priority: row.priority,
      patientName: row.patients.full_name, clinicianName: row.doctors.full_name,
    })), nextPage: rows.length > pageSize ? page + 1 : null }, 200);
  } catch { return json({ error: "Appointment directory unavailable." }, 503); }
}
