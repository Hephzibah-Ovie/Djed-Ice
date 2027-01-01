import { cookies } from "next/headers";
import { provider, sessionCookie, staffSession } from "@/server/staff-session";

const reply = (body:unknown,status=200) => Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(request:Request) {
  try {
    const staff = await staffSession();
    if (!staff) return reply({error:"Sign in required."},401);
    const role = staff.user.user_metadata.role;
    if (!staff.hospitalId || !role || !["admin","doctor","receptionist"].includes(role)) return reply({error:"Booking not permitted."},403);
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token) return reply({error:"Sign in required."},401);
    const params = new URL(request.url).searchParams;
    const raw = params.get("page") ?? "1";
    if ([...params.keys()].some(k=>k!=="page") || params.getAll("page").length>1 || !/^[1-9]\d{0,5}$/.test(raw)) return reply({error:"Invalid page."},400);
    const page=Number(raw);
    const q = new URLSearchParams({select:"id,full_name",hospital_id:"eq."+staff.hospitalId,order:"full_name.asc,id.asc",limit:"26",offset:String((page-1)*25)});
    if (role !== "admin") q.set("doctor_user_id","eq."+staff.user.id);
    const res=await provider("/rest/v1/doctors?"+q,token);
    if(!res.ok) throw new Error();
    const rows=await res.json();
    if(!Array.isArray(rows)||!rows.every(r=>typeof r?.id==="string" && typeof r.full_name==="string")) throw new Error();
    return reply({clinicians:rows.slice(0,25).map(r=>({id:r.id,name:r.full_name})),nextPage:rows.length>25?page+1:null});
  } catch {return reply({error:"Clinician lookup unavailable."},503);}
}
