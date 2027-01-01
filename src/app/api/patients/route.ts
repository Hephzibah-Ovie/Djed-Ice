import { cookies } from "next/headers";
import { provider, sessionCookie, staffSession } from "@/server/staff-session";

const PAGE_SIZE = 25;
const textField = (value: unknown, limit: number): value is string =>
  typeof value === "string" && !!value.trim() && value.length <= limit;

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return reply({error: "Invalid origin."}, 403);
  try {
    const session = await staffSession();
    if (!session) return reply({error: "Sign in required."}, 401);
    if (!session.hospitalId || !["admin", "nurse", "receptionist"].includes(session.user.user_metadata.role ?? ""))
      return reply({error: "Registration is not available for this account."}, 403);
    const input = await request.json().catch(() => null);
    if (!input || typeof input !== "object" || Object.keys(input).some(k => !["name","phone","gender","birthDate","address"].includes(k)) ||
        !textField(input.name,160) || !textField(input.phone,40) || !textField(input.gender,40) ||
        typeof input.birthDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate) ||
        !Number.isFinite(Date.parse(input.birthDate)) || new Date(input.birthDate).toISOString().slice(0,10) !== input.birthDate ||
        input.birthDate > new Date().toISOString().slice(0,10) ||
        (input.address !== undefined && (typeof input.address !== "string" || input.address.length > 500)))
      return reply({error: "Provide a name, phone, gender and valid non-future birth date."}, 400);
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token) return reply({error: "Sign in required."}, 401);
    const result = await provider("/rest/v1/patients", token, { hospital_id: session.hospitalId,
      full_name: input.name.trim(), phone: input.phone.trim(), gender: input.gender.trim(),
      date_of_birth: input.birthDate, address: input.address?.trim() ? {text: input.address.trim()} : {} });
    if (!result.ok) return reply({error: "Patient registration was not accepted."}, result.status === 403 ? 403 : 503);
    return reply({created: true}, 201);
  } catch { return reply({error: "Registration unavailable."}, 503); }
}
const reply = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
  try {
    const session = await staffSession();
    if (!session) return reply({ error: "Sign in required." }, 401);
    if (!session.hospitalId) return reply({ error: "Hospital assignment required." }, 403);

    const params = new URL(request.url).searchParams;
    const page = Number(params.get("page") ?? 1);
    const term = (params.get("q") ?? "").trim();
    if (params.getAll("q").length > 1 || term.length > 100 || (term && !/^[\p{L}\p{M}\p{N} .'’-]+$/u.test(term)))
      return reply({error:"Invalid name search."},400);
    if ([...params.keys()].some(key => key !== "page" && key !== "q") || params.getAll("page").length > 1 ||
        !Number.isSafeInteger(page) || page < 1 || page > 100000)
      return reply({ error: "Expected a positive page number." }, 400);

    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token) return reply({ error: "Sign in required." }, 401);
    const query = new URLSearchParams({
      select: "id,full_name", hospital_id: "eq." + session.hospitalId,
      order: "full_name.asc,id.asc", offset: String((page - 1) * PAGE_SIZE), limit: String(PAGE_SIZE + 1),
    });
    if (term) query.set("full_name","ilike.*"+term+"*");
    const result = await provider("/rest/v1/patients?" + query, token);
    if (!result.ok) return reply({ error: "Patient directory unavailable." }, 503);
    const rows: unknown = await result.json();
    if (!Array.isArray(rows) || !rows.every(row => row && typeof row.id === "string" && typeof row.full_name === "string"))
      return reply({ error: "Patient directory unavailable." }, 503);
    return reply({ patients: rows.slice(0, PAGE_SIZE).map(row => ({ id: row.id, name: row.full_name })),
      nextPage: rows.length > PAGE_SIZE ? page + 1 : null }, 200);
  } catch {
    return reply({ error: "Patient directory unavailable." }, 503);
  }
}
