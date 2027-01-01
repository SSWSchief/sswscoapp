"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

type Snapshot = {
  checkedAt: string;
  inventory: { size: string; total: number; yard: number; committed: number; unallocatedDemand: number; candidates: number }[];
};

export function WebsiteAvailabilityPanel() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [reserve, setReserve] = useState<Record<string, number>>({});
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/website-availability", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Unavailable");
        const data: Snapshot = await response.json();
        if (active) { setSnapshot(data); setFailed(false); }
      } catch {
        if (active) { setSnapshot(null); setFailed(true); }
      }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, [refresh]);
  return (
    <Card>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-brand-charcoal">Website rental readiness</h2>
            <p className="text-sm text-brand-steel">Internal planning only · Online bookings disabled in this integration</p>
          </div>
          <Button variant="secondary" onClick={() => { setSnapshot(null); setFailed(false); setRefresh(n => n + 1); }}>Refresh inventory</Button>
        </div>
        {failed ? <p role="alert">Availability could not be verified. Do not promise a rental.</p> : !snapshot ? <p>Checking inventory…</p> :
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {snapshot.inventory.map(i => (
                <div key={i.size} className="rounded border border-brand-ice p-4 space-y-2">
                  <h3 className="font-semibold">{i.size}</h3>
                  <p className="text-sm">Fleet: {i.total} · In yard: {i.yard} · Assigned: {i.committed}</p>
                  <p className="text-sm">Additional delivery/swap demand: {i.unallocatedDemand}</p>
                  <label className="flex items-center gap-2 text-sm">
                    Swap reserve (preview)
                    <input className="w-20 rounded border p-2" type="number" min={0} max={i.total} step={1}
                      value={reserve[i.size] ?? 0} onChange={e => {
                        const n = Number(e.target.value);
                        setReserve(old => ({ ...old, [i.size]: Number.isFinite(n) ? Math.min(i.total, Math.max(0, Math.floor(n))) : 0 }));
                      }} />
                  </label>
                  <p className="text-xl font-semibold">{Math.max(0, i.candidates - (reserve[i.size] ?? 0))} potential rental candidates</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-brand-steel">Checked {new Date(snapshot.checkedAt).toLocaleString("en-US", {timeZone: "America/Los_Angeles"})} PT. Reserves are a temporary preview, not saved. Driver, truck, delivery date and existing reservations must still be confirmed.</p>
          </>
        }
      </div>
    </Card>
  );
}
