import { cookies } from "next/headers";
import { provider, sessionCookie, staffSession } from "@/server/staff-session";

const reply = (body: unknown, status: number) => Response.json(body, {status, headers: {"Cache-Control":"private, no-store"}});
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function PATCH(req: Request, ctx: {params: Promise<{id:string}>}) {
  if (req.headers.get("origin") !== new URL(req.url).origin) return reply({error:"Invalid origin."},403);
  try {
    const staff = await staffSession();
    if (!staff) return reply({error:"Sign in required."},401);
    const role = staff.user.user_metadata.role;
    if (!staff.hospitalId || (role !== "admin" && role !== "doctor")) return reply({error:"Update not permitted."},403);
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token) return reply({error:"Sign in required."},401);
    const {id} = await ctx.params;
    const b = await req.json().catch(() => null);
    if (!uuid.test(id) || !b || !["cancel","reschedule","confirm","complete"].includes(b.action) ||
        Object.keys(b).some(k => k !== "action" && !(k === "date" && b.action === "reschedule")))
      return reply({error:"Invalid appointment change."},400);
    if (b.action === "reschedule" && (typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) ||
        !Number.isFinite(Date.parse(b.date)) || new Date(b.date).toISOString().slice(0,10) !== b.date))
      return reply({error:"Provide a valid appointment date."},400);
    if (b.action === "complete" && role !== "doctor") return reply({error:"Only the assigned doctor can complete this visit."},403);
    const scope = new URLSearchParams({id:"eq."+id,
      select:"id,status,patients!inner(hospital_id),doctors!inner(hospital_id)",
      "patients.hospital_id":"eq."+staff.hospitalId, "doctors.hospital_id":"eq."+staff.hospitalId});
    if (role === "doctor") scope.set("doctors.doctor_user_id","eq."+staff.user.id);
    const lookup = await provider("/rest/v1/appointments?"+scope,token);
    if (!lookup.ok) return reply({error:"Appointment unavailable."},503);
    const [row] = await lookup.json();
    if (!row || row.id !== id || row.patients?.hospital_id !== staff.hospitalId || row.doctors?.hospital_id !== staff.hospitalId)
      return reply({error:"Appointment not found."},404);
    const target = b.action === "confirm" ? "Confirmed" : b.action === "complete" ? "Completed" : b.action === "cancel" ? "Cancelled" : null;
    if (target && target === row.status) return reply({updated:false},200);
    if (b.action === "complete" && row.status !== "Confirmed")
      return reply({error:"Only confirmed appointments can be completed."},409);
    if (!["Pending","Confirmed"].includes(row.status)) return reply({error:"Appointment is no longer active."},409);
    // Guard the update itself against a concurrent terminal transition; RLS is reapplied.
    const q = new URLSearchParams({id:"eq."+id,status:"eq."+row.status,select:"id"});
    const res = await provider("/rest/v1/appointments?"+q,token,
      target ? {status:target} : {appointment_date:b.date}, "PATCH");
    if (!res.ok) return reply({error:"Change not accepted."},res.status === 403 ? 403 : 503);
    const changed = await res.json();
    return changed.length === 1 && changed[0].id === id ? reply({updated:true},200) :
      reply({error:"Appointment changed or is no longer accessible. Refresh the queue."},409);
  } catch { return reply({error:"Appointment update unavailable."},503); }
}
