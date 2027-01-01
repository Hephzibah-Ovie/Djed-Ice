import { provider } from "@/server/staff-session";

export async function GET() {
  try {
    const res=await provider("/rest/v1/rpc/onboarding_hospitals");
    if(!res.ok) throw new Error();
    const rows:unknown=await res.json();
    if(!Array.isArray(rows)||!rows.every(r=>typeof r?.name==="string" && typeof r.id==="string")) throw new Error();
    return Response.json(rows.map(({id,name})=>({id,name})),{headers:{"Cache-Control":"no-store"}});
  } catch {return Response.json({error:"Directory unavailable."},{status:503});}
}
