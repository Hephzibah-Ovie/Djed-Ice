import { cookies } from "next/headers";
import { provider, sessionCookie, staffSession } from "@/server/staff-session";

const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export async function GET() {
  try { return reply(await staffSession()); } catch { return reply(null, 503); }
}

export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin) return reply(null, 403);
  try {
    const { action, email, password, fullName } = await req.json();
    const jar = await cookies();
    if (action === "logout") {
      const token = jar.get(sessionCookie)?.value;
      jar.delete(sessionCookie);
      if (token) await provider("/auth/v1/logout?scope=local", token, undefined, "POST").catch(() => null);
      return reply({ ok: true });
    }
    if (!["login","signup"].includes(action) || typeof email !== "string" || typeof password !== "string")
      return reply({ error: "Invalid request." }, 400);
    const signup = action === "signup";
    const response = await provider(signup ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password", undefined,
      signup ? { email, password, data: { full_name: typeof fullName === "string" ? fullName : "" } } : { email, password });
    if (!response.ok) return reply({ error: signup ? "Registration could not be completed." : "Sign-in failed." }, 400);
    const data = await response.json();
    if (typeof data.access_token !== "string") return signup ? reply({ confirm: true }) : reply(null, 502);
    jar.set(sessionCookie, data.access_token, { httpOnly: true, secure: process.env.NODE_ENV === "production",
      sameSite: "lax", path: "/", maxAge: Math.min(Number(data.expires_in) || 3600, 3600) });
    return reply({ ok: true });
  } catch { return reply({ error: "Authentication is unavailable." }, 503); }
}
