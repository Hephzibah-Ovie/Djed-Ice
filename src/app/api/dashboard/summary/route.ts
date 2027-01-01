import { cookies } from "next/headers";
import type { DashboardSummary } from "@/features/dashboard/summary";
import { provider, sessionCookie, staffSession } from "@/server/staff-session";

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function visibleCount(table: "patients" | "appointments", hospital: string, token: string, status?: string) {
  const filter = "eq." + hospital;
  const query = new URLSearchParams({ select: "id", limit: "1" });
  if (table === "patients") query.set("hospital_id", filter);
  else {
    query.set("select", "id,patients!inner(hospital_id),doctors!inner(hospital_id)");
    query.set("patients.hospital_id", filter);
    query.set("doctors.hospital_id", filter);
    if (status) query.set("status", "eq." + status);
  }
  const result = await provider("/rest/v1/" + table + "?" + query, token, undefined, "HEAD");
  const total = result.headers.get("content-range")?.split("/")[1];
  if (!result.ok || !total || !/^\d+$/.test(total) || !Number.isSafeInteger(Number(total)))
    throw new Error("Count unavailable");
  return Number(total);
}

export async function GET() {
  try {
    const session = await staffSession();
    if (!session) return reply({ error: "Sign in required." }, 401);
    if (!session.hospitalId) return reply({ error: "Hospital assignment required." }, 403);
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token) return reply({ error: "Sign in required." }, 401);
    const h = session.hospitalId;
    const [patients, appointments, pending, confirmed] = await Promise.all([
      visibleCount("patients", h, token), visibleCount("appointments", h, token),
      visibleCount("appointments", h, token, "Pending"), visibleCount("appointments", h, token, "Confirmed"),
    ]);
    return reply({ patients, appointments, pending, confirmed } satisfies DashboardSummary);
  } catch { return reply({ error: "Dashboard counts unavailable." }, 503); }
}
