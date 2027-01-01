import { cookies } from "next/headers";
import { parseHospital } from "@/features/onboarding/hospital-choice";
import { provider, sessionCookie, staffSession } from "@/server/staff-session";

const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export async function GET() {
  try { return reply(await staffSession()); } catch { return reply(null, 503); }
}

export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin) return reply(null, 403);
  try {
    const { action, email, password, fullName, requestedRole, hospital } = await req.json();
    const jar = await cookies();
    if (action === "logout") {
      const token = jar.get(sessionCookie)?.value;
      jar.delete(sessionCookie);
      if (token) await provider("/auth/v1/logout?scope=local", token, undefined, "POST").catch(() => null);
      return reply({ ok: true });
    }
    const choice=parseHospital(hospital);
    let hospitalLabel="";
    if(action==="signup" || action==="request-hospital"){
      if(!choice || !["Doctor","Nurse","Receptionist","Admin"].includes(requestedRole)) return reply({error:"Choose your hospital and staff role."},400);
      if("id" in choice){
        const q=new URLSearchParams({id:"eq."+choice.id,select:"id,name"});
        const matches=await provider("/rest/v1/rpc/onboarding_hospitals?"+q);
        if(!matches.ok)return reply({error:"Hospital directory unavailable. Enter the hospital name instead."},503);
        const [h]=await matches.json();
        if(!h || h.id!==choice.id || typeof h.name!=="string")return reply({error:"Choose a listed hospital."},400);
        hospitalLabel=h.name;
      }else hospitalLabel=choice.name;
    }
    const requestData={requested_role:requestedRole,requested_hospital:choice,requested_hospital_label:hospitalLabel};
    if(action==="request-hospital"){
      const token=jar.get(sessionCookie)?.value;
      if(!token)return reply({error:"Sign in required."},401);
      const session=await staffSession();
      if(!session)return reply({error:"Sign in required."},401);
      if(session.hospitalId)return reply({error:"Already assigned."},409);
      const saved=await provider("/auth/v1/user",token,{data:requestData},"PUT");
      return saved.ok?reply({ok:true}):reply({error:"Request not saved."},503);
    }
    if (!["login","signup"].includes(action) || typeof email !== "string" || typeof password !== "string")
      return reply({ error: "Invalid request." }, 400);
    const signup = action === "signup";
    if (signup && !["Doctor","Nurse","Receptionist","Admin"].includes(requestedRole))
      return reply({ error: "Select a staff role." }, 400);
    const response = await provider(signup ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password", undefined,
      signup ? { email, password, data: { full_name: typeof fullName === "string" ? fullName : "", ...requestData } } : { email, password });
    if (!response.ok) return reply({ error: signup ? "Registration could not be completed." : "Sign-in failed." }, 400);
    const data = await response.json();
    if (typeof data.access_token !== "string") return signup ? reply({ confirm: true }) : reply(null, 502);
    jar.set(sessionCookie, data.access_token, { httpOnly: true, secure: process.env.NODE_ENV === "production",
      sameSite: "lax", path: "/", maxAge: Math.min(Number(data.expires_in) || 3600, 3600) });
    return reply({ ok: true });
  } catch { return reply({ error: "Authentication is unavailable." }, 503); }
}
