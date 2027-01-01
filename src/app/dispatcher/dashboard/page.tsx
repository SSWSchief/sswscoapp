"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Topbar } from "@/components/dispatcher/Topbar";
import { CreateJobModal } from "@/components/dispatcher/CreateJobModal";
import { TodaysJobs } from "@/components/dispatcher/TodaysJobs";
import { PickupsDue } from "@/components/dispatcher/PickupsDue";
import { UnsentConfirmations } from "@/components/dispatcher/UnsentConfirmations";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { StatCard } from "@/components/ui/StatCard";
import { Icon } from "@/components/ui/Icon";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { useOperations } from "@/components/system/OperationsProvider";
import { useExpandedOperations } from "@/components/system/ExpandedOperationsProvider";
import { jobsForPacificDay } from "@/lib/job-dates";
import { pacificDate, summarizeTime } from "@/lib/time-clock";
import { completionDate, loadCompletedJobHistory } from "@/lib/completed-job-history";
import { JobStatusBadge } from "@/components/ui/StatusBadge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { JobPaymentProgress } from "@/components/dispatcher/JobPaymentProgress";
import type { Job } from "@/lib/types";

export default function DashboardPage() {
  const [createOpen, setCreateOpen] = useState(false);
  const { jobs, activities, users, openPlacements, timeEntries, timeRequests, dumpsters, customers } =
    useOperations();
  const { pretripSubmissions, invoices } = useExpandedOperations();
  const todaysJobs = jobsForPacificDay(jobs);
  const unassignedJobs = todaysJobs.filter(
    (job) => !job.assignedDriverId && job.status === "pending",
  ).length;
  const activeJobs = todaysJobs.filter((job) =>
    ["en_route", "arrived"].includes(job.status),
  ).length;
  const failedPretrips = pretripSubmissions.filter(
    (submission) => submission.hasFailures,
  ).length;
  const pendingTimeRequests = timeRequests.filter(
    (request) => request.status === "pending",
  ).length;
  const openReceivables = invoices.filter(
    (invoice) => !["paid", "void"].includes(invoice.status),
  ).length;
  const stats = {
    enRoute: todaysJobs.filter((job) => job.status === "en_route").length,
    arrived: todaysJobs.filter((job) => job.status === "arrived").length,
    completed: todaysJobs.filter((job) => job.status === "complete").length,
    pending: todaysJobs.filter((job) => job.status === "pending").length,
    // An active employee is not necessarily working a shift. The time clock
    // is the source of truth for who is on duty, including someone on break.
    driversOnDuty: users.filter(
      (user) =>
        user.role === "driver" &&
        user.status === "active" &&
        summarizeTime(user.id, timeEntries).phase !== "out",
    ).length,
    // Truck maintenance status says whether the asset is dispatchable; its
    // current job says whether it is actually in use.
    trucksInUse: jobs.filter(
      (job) =>
        Boolean(job.assignedTruckId) &&
        ["en_route", "arrived"].includes(job.status),
    ).length,
    // Open placement is authoritative for a dumpster physically at a site.
    dumpstersOut: openPlacements.length,
  };
  const activity = activities.slice(0, 4);
  const [completed, setCompleted] = useState<Job[] | null>(null);
  const [historyError, setHistoryError] = useState(false);
  useEffect(() => {
    let active = true;
    void loadCompletedJobHistory().then((rows) => {
      if (active) { setCompleted(rows); setHistoryError(false); }
    }).catch(() => { if (active) setHistoryError(true); });
    return () => { active = false; };
  }, [jobs]);
  const yard = dumpsters.filter((d) => d.status === "in_yard").length;
  const recent = [...new Map([...jobs, ...(completed ?? [])].map((j) => [j.id, j])).values()]
    .sort((a, b) => (b.status === "complete" ? completionDate(b) : b.scheduledFor)
      .localeCompare(a.status === "complete" ? completionDate(a) : a.scheduledFor)).slice(0, 5);
  const monthKeys = Array.from({ length: 4 }, (_, i) => {
    const today = pacificDate(new Date());
    const month = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - (3-i), 1));
    return { key: month.toISOString().slice(0, 7), label: month.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) };
  });
  const monthly = monthKeys.map(m => ({ ...m, value: completed?.filter(j => pacificDate(completionDate(j)).startsWith(m.key)).length ?? 0 }));
  const maximum = Math.max(1, ...monthly.map(m => m.value));

  return (
    <>
      <Topbar
        title="Operations Overview"
        action={
          <Button onClick={() => setCreateOpen(true)}>
            <Icon name="plus" width={18} height={18} />
            <span className="hidden sm:inline">New Job</span>
          </Button>
        }
      />

      <div className="portal-content portal-stack">
        <section className="ow-hero ow-hero-operations" aria-label="SSWS Operations Command">
          <div className="ow-hero-copy">
            <p className="ow-hero-eyebrow">SOUTHERN NEVADA · OPERATIONS</p>
            <h2 className="font-heading">Operations<br />Command</h2>
            <p className="ow-hero-slogan">Built for jobs that don’t stop.</p>
            <Button onClick={() => setCreateOpen(true)}><Icon name="plus" width={18} height={18} />New Job</Button>
          </div>
        </section>
        <JobPaymentProgress />
        <div className="ow-summary-grid">
          <Link href="/dispatcher/jobs?status=complete"><StatCard label="Completed Lifetime (Operations)" value={completed?.length ?? "—"} tone="green" sublabel={historyError ? "Open history to retry" : "All recorded completions"} /></Link>
          <Link href="/dispatcher/jobs?status=arrived"><StatCard label="Arrived Jobs" value={jobs.filter(j => j.status === "arrived").length} tone="amber" sublabel="Awaiting completion" /></Link>
          <Link href="/dispatcher/dumpsters"><StatCard label="Containers in Yard" value={`${yard}/${dumpsters.length}`} tone="blue" sublabel="Current inventory" /></Link>
          <Link href="/dispatcher/dumpsters"><StatCard label="Active Rentals" value={openPlacements.length} sublabel="Open placements" /></Link>
        </div>
        <div className="ow-preview-grid">
          <Card>
            <CardHeader title="Dispatch & Job History" action={<Link className="text-brand-blue text-sm" href="/dispatcher/jobs">All jobs →</Link>} />
            {recent.length ? <Table><THead><TH>Job #</TH><TH>Customer</TH><TH>Service</TH><TH>Status</TH><TH>Date</TH></THead><TBody>
              {recent.map(j => <TR key={j.id}><TD><Link className="font-semibold text-brand-blue" href={`/dispatcher/jobs/${j.id}`}>{j.reference}</Link></TD><TD>{customers.find(c => c.id === j.customerId)?.name ?? "—"}</TD><TD>{j.serviceType}<p className="text-xs text-brand-steel">{j.dumpsterSize}</p></TD><TD><JobStatusBadge status={j.status} /></TD><TD className="whitespace-nowrap">{pacificDate(j.status === "complete" ? completionDate(j) : j.scheduledFor)}</TD></TR>)}
            </TBody></Table> : <p className="p-5 text-brand-steel">No jobs recorded.</p>}
            <div className="ow-panel-footer">{recent.length} recent jobs · <Link href="/dispatcher/jobs?status=complete">Completed history →</Link></div>
          </Card>
          <Card>
            <CardHeader title="Container Inventory" action={<Link className="text-brand-blue text-sm" href="/dispatcher/dumpsters">Dumpsters →</Link>} />
            <div className="ow-inventory-photo" role="img" aria-label="Silver State roll-off equipment" />
            <div className="ow-inventory-body">
              <div className="ow-gauge" aria-label={`${yard} out of ${dumpsters.length} in yard`}><svg viewBox="0 0 110 110" aria-hidden="true"><circle cx="55" cy="55" r="46" fill="none" stroke="#304358" strokeWidth="12" /><circle cx="55" cy="55" r="46" fill="none" stroke="#619bd0" strokeWidth="12" pathLength="100" strokeDasharray={`${dumpsters.length ? yard / dumpsters.length * 100 : 0} 100`} transform="rotate(-90 55 55)" /></svg><div><b>{yard}/{dumpsters.length}</b><small>IN YARD</small></div></div>
              <div className="ow-inventory-legend">{["10 Yard", "20 Yard", "30 Yard", "40 Yard"].filter(size => dumpsters.some(d=>d.size===size)).map(size => <div key={size}><span>{size}</span><b>{dumpsters.filter(d=>d.size===size).length}</b></div>)}<div><span>On site</span><b>{openPlacements.length}</b></div></div>
            </div>
          </Card>
        </div>
        <div className="ow-preview-grid ow-preview-equal">
          <Card>
            <CardHeader title="Completed Jobs by Month" action={<Link className="text-brand-blue text-sm" href="/dispatcher/reports">View reports →</Link>} />
            {completed && !historyError ? <div className="ow-chart" role="img" aria-label={monthly.map(m => `${m.label}: ${m.value}`).join(", ")}><svg viewBox="0 0 400 160" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs><linearGradient id="ow-bar-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#619bd0" /><stop offset="100%" stopColor="#105499" /></linearGradient></defs>{[25,50,75,100,125].map(y => <line key={y} x1="0" x2="400" y1={y} y2={y} stroke="#304358" />)}{monthly.map((m,i) => { const h=m.value/maximum*96; const x=i*100+25; return <g key={m.key}><rect x={x} y={125-h} width="50" height={h} rx="3" fill="url(#ow-bar-fill)" stroke="#619bd0" /><text x={x+25} y={Math.max(12,120-h)} textAnchor="middle" fill="#f2f6fb" fontSize="12">{m.value}</text><text x={x+25} y="147" textAnchor="middle" fill="#a8b8ca" fontSize="12">{m.label}</text></g>; })}</svg></div> : <p className="p-5 text-brand-steel">{historyError ? "Completed history is unavailable." : "Loading completion history…"}</p>}
          </Card>
          <Card>
          <CardHeader title="Needs Attention" />
          <div className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-3">
            <AttentionLink
              label="Unassigned Jobs"
              value={unassignedJobs}
              href="/dispatcher/jobs?queue=unassigned"
              tone={unassignedJobs ? "urgent" : "clear"}
            />
            <AttentionLink
              label="Active Jobs"
              value={activeJobs}
              href="/dispatcher/jobs?status=active"
              tone="normal"
            />
            <AttentionLink
              label="Time Requests"
              value={pendingTimeRequests}
              href="/dispatcher/time-clock"
              tone={pendingTimeRequests ? "urgent" : "clear"}
            />
            <AttentionLink
              label="Failed Pre-Trips"
              value={failedPretrips}
              href="/dispatcher/reports"
              tone={failedPretrips ? "urgent" : "clear"}
            />
            <AttentionLink
              label="Open Invoices"
              value={openReceivables}
              href="/dispatcher/invoices"
              tone="normal"
            />
          </div>
        </Card>
        </div>

        <div className="portal-metric-grid" aria-label="Today's job status">
          <StatCard value={stats.enRoute} label="En Route" tone="blue" />
          <StatCard value={stats.arrived} label="Arrived" tone="blue" />
          <StatCard value={stats.completed} label="Complete" tone="green" />
          <StatCard
            value={stats.pending}
            label="Pending"
            sublabel="Not Started"
            tone="amber"
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <TodaysJobs />

          <div className="space-y-6">
            <UnsentConfirmations />
            <PickupsDue />
            <Card>
              <CardHeader title="At a Glance" />
              <dl className="px-5 py-2 divide-y divide-gray-100">
                <Glance label="Drivers On Duty" value={stats.driversOnDuty} />
                <Glance label="Trucks In Use" value={stats.trucksInUse} />
                <Glance label="Dumpsters Out" value={stats.dumpstersOut} />
                <Glance label="Jobs Complete" value={stats.completed} />
              </dl>
            </Card>

            <Card>
              <CardHeader title="Recent Activity" />
              <ul className="px-5 py-3 space-y-3">
                {activity.map((item) => (
                  <Activity
                    key={item.id}
                    text={item.body}
                    iso={item.createdAt}
                  />
                ))}
              </ul>
              <div className="px-5 pb-4">
                <Link
                  href="/dispatcher/jobs"
                  className="text-sm font-medium text-brand-blue hover:underline"
                >
                  View all activity →
                </Link>
              </div>
            </Card>
          </div>
        </div>
      </div>

      <CreateJobModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </>
  );
}

function AttentionLink({
  label,
  value,
  href,
  tone,
}: {
  label: string;
  value: number;
  href: string;
  tone: "urgent" | "normal" | "clear";
}) {
  const toneClass =
    tone === "urgent"
      ? "border-amber-300 bg-amber-50 text-amber-900"
      : tone === "clear"
        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
        : "border-brand-ice bg-white text-brand-charcoal";
  return (
    <Link
      href={href}
      className={`rounded border p-3 transition-colors hover:border-brand-blue hover:bg-brand-mist ${toneClass}`}
    >
      <div className="font-heading text-2xl font-bold">{value}</div>
      <div className="text-xs font-semibold uppercase tracking-wide">
        {label}
      </div>
      <div className="mt-2 text-xs text-brand-blue">Open →</div>
    </Link>
  );
}

function Glance({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className="text-sm text-brand-steel">{label}</dt>
      <dd className="text-sm font-semibold text-brand-charcoal">{value}</dd>
    </div>
  );
}

function Activity({ text, iso }: { text: string; iso: string }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-brand-blue shrink-0" />
      <div>
        <p className="text-sm text-brand-charcoal">{text}</p>
        <p className="text-xs text-brand-silver">
          <RelativeTime iso={iso} />
        </p>
      </div>
    </li>
  );
}
