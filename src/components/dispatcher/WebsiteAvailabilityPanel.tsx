"use client";

import React, { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { FormField, Input } from "@/components/ui/Field";
import { previewWebsitePolicy, shiftCalendarDate, validDate, type SavedWebsitePolicy, type WebsitePolicy } from "@/lib/website-availability";

type Snapshot = {
  checkedAt: string; today: string; date: string; scheduledStops: number;
  settings: SavedWebsitePolicy;
  inventory: { size: string; total: number; yard: number; committed: number; unallocatedDemand: number; candidates: number }[];
};

export function WebsiteAvailabilityPanel() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [draft, setDraft] = useState<SavedWebsitePolicy | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [date, setDate] = useState("");
  const [blockDate, setBlockDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState(false);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/website-availability" + (date ? "?date=" + encodeURIComponent(date) : ""), { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Unavailable");
        const data: Snapshot = await response.json();
        if (active) {
          setSnapshot(data); setFailed(false);
          setDraft(old => old ?? data.settings);
        }
      } catch {
        if (active) { setSnapshot(null); setFailed(true); }
      }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, [refresh, date]);
  const change = (patch: Partial<WebsitePolicy>) => {
    setDraft(old => old ? { ...old, ...patch } : old);
    setMessage("");
  };
  const save = async () => {
    if (!draft || !snapshot) return;
    setSaving(true); setMessage(""); setSaveError(false);
    try {
      const response = await fetch("/api/website-availability", {
        method: "PUT", headers: {"Content-Type":"application/json"}, body: JSON.stringify(draft),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Settings not saved");
      setDraft(data.settings); setSnapshot(old => old ? {...old, settings: data.settings} : old);
      setMessage("Dispatch settings saved.");
    } catch (e) {
      setSaveError(true); setMessage(e instanceof Error ? e.message : "Settings not saved");
    } finally { setSaving(false); }
  };
  const preview = snapshot && draft ? previewWebsitePolicy(draft, snapshot.today, snapshot.date, snapshot.scheduledStops, snapshot.inventory) : null;
  const dirty = !!(snapshot && draft && JSON.stringify(snapshot.settings) !== JSON.stringify(draft));
  const number = (key: "reserve_20" | "reserve_40" | "daily_capacity" | "lead_days", value: string, cap: number) => {
    const n = Number(value);
    if (Number.isFinite(n)) change({ [key]: Math.max(0, Math.min(cap, Math.floor(n))) });
  };
  return (
    <Card>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-brand-charcoal">Website availability controls</h2>
            <p className="text-sm text-brand-steel">Booking confirmation stays with dispatch. When enabled, website requests use the saved controls below.</p>
          </div>
          <Button type="button" variant="secondary" disabled={saving} onClick={() => {
            setSnapshot(null); setDraft(null); setFailed(false); setMessage(""); setRefresh(n => n + 1);
          }}>{dirty ? "Discard edits & refresh" : "Refresh inventory"}</Button>
        </div>
        {failed ? <p role="alert">Inventory or settings could not be verified. Online requests must remain disabled.</p> : !snapshot || !draft || !preview ? <p>Checking inventory…</p> :
          <>
            <fieldset disabled={saving} className="space-y-4">
              <label className="flex items-center gap-3 rounded border border-brand-ice p-3 font-semibold">
                <input type="checkbox" checked={draft.requests_paused} onChange={e => change({ requests_paused: e.target.checked })} />
                Pause all website rental requests
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                {snapshot.inventory.map(i => {
                  const small = i.size === "20 Yard";
                  const key = small ? "reserve_20" : "reserve_40";
                  const result = preview.inventory.find(x => x.size === i.size);
                  return (
                    <div key={i.size} className="rounded border border-brand-ice p-4 space-y-3">
                      <h3 className="font-semibold">{i.size}</h3>
                      <p className="text-sm">Fleet: {i.total} · In yard: {i.yard} · Assigned: {i.committed}</p>
                      <p className="text-sm">Other outstanding delivery/swap demand: {i.unallocatedDemand}</p>
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={small ? draft.allow_20 : draft.allow_40} onChange={e => change(small ? {allow_20:e.target.checked} : {allow_40:e.target.checked})} />
                        Accept requests for this size
                      </label>
                      <FormField label="Containers reserved for swaps" hint="Held back from online rentals only; normal dispatch is unchanged.">
                        <Input type="number" min={0} max={1000} value={draft[key]} onChange={e => number(key,e.target.value,1000)} />
                      </FormField>
                      <p className="text-xl font-semibold">{result?.candidates ?? 0} potential rental candidates before pending website requests</p>
                      {result?.reason && <p className="text-sm text-brand-steel">{result.reason}</p>}
                      {draft[key] > i.candidates && <p className="text-sm text-brand-steel">Reserve exceeds current free inventory; none will be offered.</p>}
                    </div>
                  );
                })}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Daily total service stops" hint="Existing scheduled jobs count toward this limit. Zero blocks requests.">
                  <Input type="number" min={0} max={100} value={draft.daily_capacity} onChange={e => number("daily_capacity",e.target.value,100)} />
                </FormField>
                <FormField label="Minimum lead time (calendar days)" hint="Las Vegas time. Zero permits same-day requests.">
                  <Input type="number" min={0} max={90} value={draft.lead_days} onChange={e => number("lead_days",e.target.value,90)} />
                </FormField>
              </div>
              <div className="space-y-2 rounded border border-brand-ice p-3">
                <h3 className="font-semibold">Blocked delivery dates</h3>
                <div className="flex flex-wrap items-end gap-2">
                  <FormField label="Date to block">
                    <Input type="date" min={snapshot.today} value={blockDate} onChange={e => setBlockDate(e.target.value)} />
                  </FormField>
                  <Button type="button" variant="secondary" disabled={!validDate(blockDate) || blockDate < snapshot.today || draft.blocked_dates.includes(blockDate) || draft.blocked_dates.length >= 366}
                    onClick={() => { change({blocked_dates:[...draft.blocked_dates,blockDate].sort()}); setBlockDate(""); }}>Block date</Button>
                </div>
                {!draft.blocked_dates.length && <p className="text-sm text-brand-steel">No dates blocked.</p>}
                <ul className="flex flex-wrap gap-2">
                  {draft.blocked_dates.map(day => <li key={day} className="flex items-center gap-2 rounded border p-2 text-sm">
                    {day}<button type="button" className="text-brand-blue underline" aria-label={"Unblock " + day} onClick={() => change({blocked_dates:draft.blocked_dates.filter(d => d !== day)})}>Unblock</button>
                  </li>)}
                </ul>
              </div>
              <div className="rounded border border-brand-ice p-3 space-y-2">
                <FormField label="Preview availability for date">
                  <Input type="date" min={snapshot.today} max={shiftCalendarDate(snapshot.today,365)} value={snapshot.date} onChange={e => {
                    if (validDate(e.target.value) && e.target.value >= snapshot.today && e.target.value <= shiftCalendarDate(snapshot.today,365)) {
                      setSnapshot(null); setDate(e.target.value);
                    }
                  }} />
                </FormField>
                <p className="text-sm">Scheduled stops: {snapshot.scheduledStops} · Remaining daily capacity: {preview.remainingStops}</p>
                <p className="text-xs text-brand-steel">Counts are conservative, use today&apos;s inventory and do not guarantee a future delivery. Sizes share daily capacity. Confirm driver and truck before scheduling.</p>
              </div>
              <Button type="button" disabled={!dirty || saving} onClick={() => void save()}>{saving ? "Saving…" : "Save availability settings"}</Button>
            </fieldset>
            {message && <p role={saveError ? "alert" : "status"}>{message}</p>}
            <p className="text-xs text-brand-steel">Inventory checked {new Date(snapshot.checkedAt).toLocaleString("en-US", {timeZone: "America/Los_Angeles"})} PT. Settings revision {draft.revision}. {dirty ? "Unsaved changes." : "Saved policy."}</p>
          </>
        }
      </div>
    </Card>
  );
}
