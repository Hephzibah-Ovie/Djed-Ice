import { cookies } from "next/headers";
import { normalizeRole } from "@/lib/roles";

export const sessionCookie = "djed-staff-session";
export async function provider(path: string, token?: string, body?: unknown, method?: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!base || !key) throw new Error("Auth unavailable");
  // Preview must explicitly pin a separate Supabase project before any auth or data request.
  if (process.env.VERCEL_ENV === "preview") {
    const ref = process.env.DJED_PREVIEW_SUPABASE_PROJECT_REF;
    if (!ref || !/^[a-z0-9]{20}$/.test(ref) || ref === "ukihyzfmtfunqfbuctpl" ||
        base.replace(/\/$/, "") !== "https://" + ref + ".supabase.co")
      throw new Error("Preview database isolation has not been verified.");
  }
  return fetch(new URL(path, base), {
    method: method ?? (body ? "POST" : "GET"), cache: "no-store", redirect: "error",
    headers: { apikey: key, "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(method === "PATCH" ? { Prefer: "return=representation" } : {}),
      ...(method === "HEAD" ? { Prefer: "count=exact" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export async function staffSession() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return null;
  const identity = await provider("/auth/v1/user", token);
  if (!identity.ok) return null;
  const user = await identity.json();
  if (typeof user.id !== "string") return null;
  const profiles = await provider("/rest/v1/profiles?select=role,hospital_id&id=eq." + encodeURIComponent(user.id), token);
  if (!profiles.ok) throw new Error("Membership unavailable");
  const [profile] = await profiles.json();
  return { hospitalRequestLabel: typeof user.user_metadata?.requested_hospital_label === "string" ? user.user_metadata.requested_hospital_label.slice(0,120) : undefined,
    hospitalId: normalizeRole(profile?.role) ? profile.hospital_id : null,
    user: { id: user.id, email: user.email ?? "", user_metadata: { role: normalizeRole(profile?.role) ?? undefined } } };
}
