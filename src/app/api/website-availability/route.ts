import { createClient } from "@/lib/supabase/server";
import { estimateWebsiteInventory, validateWebsitePolicy, validDate, shiftCalendarDate } from "@/lib/website-availability";
import { pacificDate, pacificDayStart } from "@/lib/time-clock";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const problem = (error: string, status: number) => Response.json({ error }, { status, headers });
async function authorize() {
  const db = await createClient();
  const auth = await db.auth.getUser();
  if (auth.error || !auth.data.user) return { denied: problem("Unauthorized",401), db };
  const permissions = await Promise.all(["jobs", "dumpsters"].map(permission_key => db.rpc("has_permission", { permission_key })));
  if (permissions.some(p => p.error || p.data !== true)) return { denied: problem("Dispatch inventory access required",403), db };
  return { denied: null, db };
}

export async function GET(request: Request) {
  const { db, denied } = await authorize();
  if (denied) return denied;
  const today = pacificDate(new Date());
  const date = new URL(request.url).searchParams.get("date") ?? today;
  if (!validDate(date) || date < today || date > shiftCalendarDate(today,365)) return problem("Choose a date within the next 365 days",400);
  const [containers, jobs, placements, settings, stops] = await Promise.all([
    db.from("dumpsters").select("id,size,status", { count: "exact" }).is("deleted_at", null).limit(1000),
    db.from("jobs").select("assigned_dumpster_id,dumpster_size,service_type", { count: "exact" })
      .is("deleted_at", null).is("archived_at", null).in("status", ["pending", "en_route", "arrived"]).limit(1000),
    db.from("container_placements").select("dumpster_id", { count: "exact" }).is("retrieved_at", null).limit(1000),
    db.from("website_availability_settings").select("*").eq("id",true).single(),
    db.from("jobs").select("id", { count: "exact", head: true }).is("deleted_at",null).is("archived_at",null)
      .neq("status","cancelled").gte("scheduled_for",pacificDayStart(date)).lt("scheduled_for",pacificDayStart(shiftCalendarDate(date,1))),
  ]);
  if ([containers, jobs, placements].some(r => r.error || !r.data || r.count !== r.data.length) ||
      !containers.data || !jobs.data || !placements.data || settings.error || !settings.data || stops.error || stops.count === null) {
    return problem("Inventory or settings could not be verified",503);
  }
  return Response.json({
    checkedAt: new Date().toISOString(), onlineBookingEnabled: false,
    today, date, scheduledStops: stops.count, settings: settings.data,
    inventory: estimateWebsiteInventory(containers.data, jobs.data, placements.data),
  }, { headers });
}

export async function PUT(request: Request) {
  const { db, denied } = await authorize();
  if (denied) return denied;
  if (request.headers.get("origin") !== new URL(request.url).origin) return problem("Same-origin request required",403);
  let value: unknown;
  try { value = await request.json(); } catch { return problem("Invalid settings",400); }
  const update = validateWebsitePolicy(value);
  if (!update) return problem("Invalid settings. Check reserves, lead time, capacity and dates.",400);
  const result = await db.from("website_availability_settings").update(update.policy)
    .eq("id",true).eq("revision",update.revision).select("*").maybeSingle();
  if (result.error) return problem("Settings could not be saved",503);
  if (!result.data) return problem("Settings changed in another session. Refresh before saving.",409);
  return Response.json({ settings: result.data }, { headers });
}
