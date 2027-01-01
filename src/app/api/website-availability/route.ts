import { createClient } from "@/lib/supabase/server";
import { estimateWebsiteInventory } from "@/lib/website-availability";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  const db = await createClient();
  const auth = await db.auth.getUser();
  if (auth.error || !auth.data.user) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  const permissions = await Promise.all(["jobs", "dumpsters"].map(permission_key =>
    db.rpc("has_permission", { permission_key })));
  if (permissions.some(p => p.error || p.data !== true)) {
    return Response.json({ error: "Dispatch inventory access required" }, { status: 403, headers });
  }
  const [containers, jobs, placements] = await Promise.all([
    db.from("dumpsters").select("id,size,status", { count: "exact" }).is("deleted_at", null).limit(1000),
    db.from("jobs").select("assigned_dumpster_id,dumpster_size,service_type", { count: "exact" })
      .is("deleted_at", null).is("archived_at", null).in("status", ["pending", "en_route", "arrived"]).limit(1000),
    db.from("container_placements").select("dumpster_id", { count: "exact" }).is("retrieved_at", null).limit(1000),
  ]);
  if ([containers, jobs, placements].some(r => r.error || !r.data || r.count !== r.data.length) ||
      !containers.data || !jobs.data || !placements.data) {
    return Response.json({ error: "Inventory could not be verified" }, { status: 503, headers });
  }
  return Response.json({
    checkedAt: new Date().toISOString(), onlineBookingEnabled: false,
    inventory: estimateWebsiteInventory(containers.data, jobs.data, placements.data),
  }, { headers });
}
