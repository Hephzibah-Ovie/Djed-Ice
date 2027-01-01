import { directoryAccess, listStaff } from "@/features/staff/directory.server";

const reply = (data: unknown, status: number) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
  try {
    const access = await directoryAccess();
    if (access.status === 401) return reply({error: "Sign in required."}, 401);
    if (access.status === 403) return reply({error: "Hospital administrator access required."}, 403);
    const params = new URL(request.url).searchParams;
    const page = params.get("page") ?? "1";
    if ([...params.keys()].some(key => key !== "page") || params.getAll("page").length > 1 || !/^[1-9]\d{0,7}$/.test(page))
      return reply({error: "Invalid directory page."}, 400);
    return reply(await listStaff(access, Number(page)), 200);
  } catch {
    return reply({error: "Staff directory unavailable."}, 503);
  }
}
