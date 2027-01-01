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
