// Conservative, internal-only estimate. Never a booking or a delivery promise.
type Container = { id: string; size: string; status: string };
type Commitment = { assigned_dumpster_id: string | null; dumpster_size: string; service_type: string };
export function estimateWebsiteInventory(containers: Container[], jobs: Commitment[], placements: { dumpster_id: string }[]) {
  const onSite = new Set(placements.map(p => p.dumpster_id));
  const held = new Set(jobs.flatMap(j => j.assigned_dumpster_id ? [j.assigned_dumpster_id] : []));
  return ["20 Yard", "40 Yard"].map(size => {
    const fleet = containers.filter(c => c.size === size);
    const yard = fleet.filter(c => c.status === "in_yard" && !onSite.has(c.id));
    const free = yard.filter(c => !held.has(c.id));
    const yardIds = new Set(yard.map(c => c.id));
    const covered = new Set<string>();
    let extraDemand = 0;
    for (const job of jobs) {
      if (job.dumpster_size !== size || !["Delivery", "Swap / Exchange"].includes(job.service_type)) continue;
      // Multiple outstanding commitments on one can still represent separate demand.
      const assigned = job.assigned_dumpster_id;
      if (assigned && yardIds.has(assigned) && !covered.has(assigned)) covered.add(assigned);
      else extraDemand++;
    }
    return { size, total: fleet.length, yard: yard.length, committed: yard.length - free.length,
      unallocatedDemand: extraDemand, candidates: Math.max(0, free.length - extraDemand) };
  });
}

export type WebsitePolicy = {
  requests_paused: boolean; allow_20: boolean; allow_40: boolean;
  reserve_20: number; reserve_40: number; daily_capacity: number; lead_days: number;
  blocked_dates: string[];
};
export type SavedWebsitePolicy = WebsitePolicy & { revision: number; updated_at: string; updated_by_id: string | null };
export const defaultWebsitePolicy: WebsitePolicy = {
  requests_paused: true, allow_20: true, allow_40: true, reserve_20: 0, reserve_40: 0,
  daily_capacity: 0, lead_days: 1, blocked_dates: [],
};
export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function shiftCalendarDate(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function validateWebsitePolicy(value: unknown): { revision: number; policy: WebsitePolicy } | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const integer = (key: string, cap: number) => typeof v[key] === "number" && Number.isInteger(v[key]) && (v[key] as number) >= 0 && (v[key] as number) <= cap;
  if (!["requests_paused","allow_20","allow_40"].every(k => typeof v[k] === "boolean") ||
      !integer("reserve_20",1000) || !integer("reserve_40",1000) || !integer("daily_capacity",100) ||
      !integer("lead_days",90) || !integer("revision",2147483646) ||
      !Array.isArray(v.blocked_dates) || v.blocked_dates.length > 366 || !v.blocked_dates.every(validDate)) return null;
  return { revision: v.revision as number, policy: {
    requests_paused: v.requests_paused as boolean, allow_20: v.allow_20 as boolean, allow_40: v.allow_40 as boolean,
    reserve_20: v.reserve_20 as number, reserve_40: v.reserve_40 as number,
    daily_capacity: v.daily_capacity as number, lead_days: v.lead_days as number,
    blocked_dates: [...new Set(v.blocked_dates as string[])].sort(),
  }};
}
export function previewWebsitePolicy(policy: WebsitePolicy, today: string, date: string, scheduledStops: number, inventory: ReturnType<typeof estimateWebsiteInventory>) {
  const reason = policy.requests_paused ? "Online requests paused"
    : date < shiftCalendarDate(today, policy.lead_days) ? "Inside required lead time"
    : policy.blocked_dates.includes(date) ? "Date blocked by dispatch"
    : scheduledStops >= policy.daily_capacity ? "Daily capacity reached" : null;
  const remainingStops = Math.max(0, policy.daily_capacity - scheduledStops);
  return { reason, remainingStops, inventory: inventory.map(i => {
    const is20 = i.size === "20 Yard";
    const enabled = is20 ? policy.allow_20 : policy.allow_40;
    const remaining = Math.max(0, i.candidates - (is20 ? policy.reserve_20 : policy.reserve_40));
    return { size: i.size, candidates: reason || !enabled ? 0 : Math.min(remaining, remainingStops),
      reason: reason ?? (!enabled ? "Size paused by dispatch" : remaining === 0 ? "No unreserved containers" : null) };
  }) };
}
