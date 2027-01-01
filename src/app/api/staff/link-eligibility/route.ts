import { directoryAccess } from "@/features/staff/directory.server";
import { isEligibility, isPair } from "@/features/staff/link-eligibility";
import { provider } from "@/server/staff-session";

const reply = (body:unknown, status:number) =>
  Response.json(body, {status, headers:{"Cache-Control":"private, no-store"}});

export async function POST(request:Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return reply({error:"Invalid origin."},403);
  try {
    const access = await directoryAccess();
    if (access.status !== 200) return reply({error:"Administrator sign-in required."},access.status);
    const pair:unknown = await request.json().catch(() => null);
    if (!isPair(pair) || new URL(request.url).search) return reply({error:"Provide only the two record references."},400);
    // No fallback to a service key or a partial RLS-filtered search for conflicting links.
    const response = await provider("/rest/v1/rpc/staff_link_eligibility",access.token,{
      staff_id:pair.staffId, profile_id:pair.profileId,
    });
    if (response.ok) {
      const result:unknown = await response.json();
      if (isEligibility(result)) return reply({result},200);
    }
  } catch { /* Do not expose upstream identifiers or permission details. */ }
  return reply({error:"Eligibility verification unavailable."},503);
}
