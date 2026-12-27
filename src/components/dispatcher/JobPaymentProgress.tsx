"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/Card";
import { StatCard } from "@/components/ui/StatCard";
import { useOperations } from "@/components/system/OperationsProvider";
import { useExpandedOperations } from "@/components/system/ExpandedOperationsProvider";
import { effectivePermissions } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import { loadCompletedJobHistory } from "@/lib/completed-job-history";
import { pacificDate } from "@/lib/time-clock";

type PaymentInvoice = { id: string; job_id: string | null; status: string; paid_at: string | null; amount_cents: number; amount_paid_cents: number; amount_remaining_cents: number };
type JobLink = { invoice_id: string; job_id: string | null };
type ChargedLine = JobLink & { amount_cents: number };
type Summary = { paid: number; month: number; invoiced: number; awaiting: number; notInvoiced: number };

async function pages<T>(read: (from: number, to: number) => PromiseLike<{data: T[] | null; error: unknown}>): Promise<T[]> {
  const all: T[] = [];
  const size = 200;
  for (let from = 0; ; from += size) {
    const {data, error} = await read(from, from + size - 1);
    if (error) throw error;
    all.push(...(data ?? []));
    if (!data || data.length < size) return all;
  }
}

async function loadSummary(): Promise<Summary> {
  const db = createClient();
  const [history, invoices, links, lines] = await Promise.all([
    loadCompletedJobHistory(),
    pages<PaymentInvoice>((from,to) => db.from("invoices").select("id,job_id,status,paid_at,amount_cents,amount_paid_cents,amount_remaining_cents").neq("status","void").order("id").range(from,to)),
    pages<JobLink>((from,to) => db.from("invoice_jobs").select("invoice_id,job_id").eq("active",true).order("invoice_id").order("job_id").range(from,to)),
    pages<ChargedLine>((from,to) => db.from("invoice_line_items").select("invoice_id,job_id,amount_cents").not("job_id","is",null).order("id").range(from,to)),
  ]);
  const byId = new Map(invoices.map(i => [i.id,i]));
  const byJob = new Map<string, Set<string>>();
  const billedJobs = new Set<string>();
  for (const i of invoices) if (i.job_id && i.amount_cents > 0) billedJobs.add(i.job_id);
  for (const line of lines) if (line.job_id && line.amount_cents > 0 && byId.has(line.invoice_id)) billedJobs.add(line.job_id);
  for (const link of [...links,...lines,...invoices.map(i=>({ invoice_id:i.id,job_id:i.job_id }))]) {
    if (!link.job_id || !byId.has(link.invoice_id)) continue;
    const set = byJob.get(link.job_id) ?? new Set<string>();
    set.add(link.invoice_id); byJob.set(link.job_id,set);
  }
  const result: Summary = { paid:0, month:0, invoiced:0, awaiting:0, notInvoiced:0 };
  const today = pacificDate(new Date());
  const month = today.slice(0,7);
  // A pickup is an operational completion, not another rental sold.
  for (const job of new Map(history.map(j=>[j.id,j])).values()) {
    if (!["delivery","swap / exchange"].includes(job.serviceType.trim().toLowerCase())) continue;
    const linked = [...(byJob.get(job.id) ?? [])].map(id => byId.get(id)!);
    const issued = linked.some(i=>i.status !== "draft");
    if (!issued || !billedJobs.has(job.id)) { result.notInvoiced++; continue; }
    result.invoiced++;
    if (!linked.every(i=>i.status==="paid" && i.amount_cents>0 && i.amount_paid_cents>=i.amount_cents && i.amount_remaining_cents===0 && i.paid_at && Number.isFinite(Date.parse(i.paid_at)))) {
      result.awaiting++; continue;
    }
    result.paid++;
    const paidAt = linked.map(i=>i.paid_at!).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
    if (pacificDate(paidAt).startsWith(month) && pacificDate(paidAt)<=today) result.month++;
  }
  return result;
}

export function JobPaymentProgress() {
  const { currentUser, jobs } = useOperations();
  const { invoices } = useExpandedOperations();
  const allowed = !!currentUser && effectivePermissions(currentUser).invoices && effectivePermissions(currentUser).jobs;
  const [summary,setSummary] = useState<Summary | null>(null);
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    if (!allowed) { setSummary(null); return; }
    let active=true;
    setFailed(false);
    setSummary(null);
    void loadSummary().then(value=>{if(active) setSummary(value);}).catch(()=>{if(active) setFailed(true);});
    return ()=>{active=false;};
  },[allowed,currentUser?.id,jobs,invoices]);
  if (!allowed) return null;
  return <Card>
    <CardHeader title="Paid Job Performance" action={<Link className="text-brand-blue text-sm" href="/dispatcher/invoices">Invoices →</Link>} />
    <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Jobs Paid This Month" value={summary?.month ?? "—"} tone="green" sublabel="By final payment date" />
      <StatCard label="Paid Jobs Lifetime" value={summary?.paid ?? "—"} tone="green" sublabel="Fully paid deliveries & swaps" />
      <StatCard label="Awaiting Payment" value={summary?.awaiting ?? "—"} tone="amber" sublabel="Invoiced, not fully paid" />
      <StatCard label="Not Yet Invoiced" value={summary?.notInvoiced ?? "—"} sublabel="No separate issued charge" />
    </div>
    <p className="px-4 pb-4 text-sm text-brand-steel">{failed ? "Payment totals unavailable. Refresh to retry." : "Counts distinct completed deliveries and swaps with a separately attributable charge and fully paid linked invoices. Pickups and unlinked payments are not counted separately. Pacific time."}</p>
  </Card>;
}
