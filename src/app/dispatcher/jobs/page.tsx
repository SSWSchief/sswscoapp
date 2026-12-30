"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Topbar } from "@/components/dispatcher/Topbar";
import { CreateJobModal } from "@/components/dispatcher/CreateJobModal";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { JobStatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/Field";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { cn, formatTime, jobStatusLabel } from "@/lib/utils";
import type { JobStatus } from "@/lib/types";
import { useOperations } from "@/components/system/OperationsProvider";
import { jobsForPacificDay } from "@/lib/job-dates";
import { completionDate, loadCompletedJobHistory } from "@/lib/completed-job-history";
import { pacificDate } from "@/lib/time-clock";
import { openPlacementForJob } from "@/lib/pickups";
import { ListFooter } from "@/components/ui/ListFooter";
import { JobConfirmationBadge, useJobConfirmationStates } from "@/components/dispatcher/JobConfirmation";

const filters: { label: string; value: JobStatus | "all" }[] = [
  { label: "All", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "En Route", value: "en_route" },
  { label: "Arrived", value: "arrived" },
  { label: "Completed", value: "complete" },
];

type JobHistoryState = { key: string; jobs: import("@/lib/types").Job[]; error: string };

type SortKey = "time" | "customer" | "status";
type StatusFilter = JobStatus | "all" | "active";

export default function JobsPage() {
  return (
    <React.Suspense fallback={<JobsPageShell />}>
      <JobsPageContent />
    </React.Suspense>
  );
}

function JobsPageContent() {
  const searchParams = useSearchParams();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const initialStatus =
    searchParams.get("status") === "active"
      ? "active"
      : filters.some((item) => item.value === searchParams.get("status"))
        ? (searchParams.get("status") as JobStatus)
        : "all";
  const [filter, setFilter] = React.useState<StatusFilter>(initialStatus);
  const [sort, setSort] = React.useState<SortKey>("time");
  const {
    jobs: allJobs,
    customers,
    dumpsters,
    trucks,
    users,
    totals,
    openPlacements,
  } = useOperations();
  const confirmations = useJobConfirmationStates();
  const todayOnly =
    searchParams.get("window") === "today" ||
    searchParams.get("queue") === "unassigned";
  const unassignedOnly = searchParams.get("queue") === "unassigned";
  const [period, setPeriod] = React.useState<"lifetime" | "range">(todayOnly ? "range" : "lifetime");
  const [from, setFrom] = React.useState(() => pacificDate(new Date()));
  const [to, setTo] = React.useState(() => pacificDate(new Date()));
  const [history, setHistory] = React.useState<JobHistoryState>({ key: "", jobs: [], error: "" });
  const showHistory = filter === "complete" && !unassignedOnly;
  const includeLifetime = filter === "all" && !todayOnly;
  const needsHistory = showHistory || includeLifetime;
  const historyPeriod = showHistory ? period : "lifetime";
  const rangeValid = historyPeriod === "lifetime" || Boolean(from && to && from <= to);
  const historyKey = historyPeriod === "lifetime" ? "lifetime" : from + ":" + to;
  React.useEffect(() => {
    setFilter(initialStatus);
    setPeriod(todayOnly ? "range" : "lifetime");
  }, [initialStatus, todayOnly]);
  const [retry, setRetry] = React.useState(0);
  React.useEffect(() => {
    if (!needsHistory || !rangeValid) return;
    let active = true;
    void loadCompletedJobHistory(historyPeriod === "range" ? from : undefined, historyPeriod === "range" ? to : undefined)
      .then((jobs) => { if (active) setHistory({ key: historyKey, jobs, error: "" }); })
      .catch(() => { if (active) setHistory({ key: historyKey, jobs: [], error: "Completed job history couldn't be loaded." }); });
    return () => { active = false; };
  }, [needsHistory, rangeValid, historyKey, historyPeriod, from, to, retry, allJobs]);
  const historyReady = history.key === historyKey && !history.error && rangeValid;
  const source = React.useMemo(() => {
    if (showHistory) return historyReady ? history.jobs : [];
    if (todayOnly) return jobsForPacificDay(allJobs);
    // Preserve active dispatch records and deduplicate lifetime completions.
    if (includeLifetime && historyReady) return [...new Map([
      ...allJobs, ...history.jobs,
    ].map(job => [job.id, job])).values()];
    return allJobs;
  }, [showHistory, historyReady, history.jobs, todayOnly, allJobs, includeLifetime]);

  const jobs = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = source.filter((j) => {
      if (filter === "active" && !["en_route", "arrived"].includes(j.status))
        return false;
      if (filter !== "all" && filter !== "active" && j.status !== filter)
        return false;
      if (unassignedOnly && j.assignedDriverId) return false;
      if (!q) return true;
      const customer = customers.find((item) => item.id === j.customerId);
      // The sales rep is searchable too, so typing a rep's name lists
      // everything they brought in — which is what recording them was for.
      const rep = users.find((item) => item.id === j.salesRepId);
      return `${j.reference} ${customer?.name ?? ""} ${j.address} ${rep?.fullName ?? ""}`
        .toLowerCase()
        .includes(q);
    });
    list = [...list].sort((a, b) => {
      if (sort === "time") return showHistory ? completionDate(b).localeCompare(completionDate(a)) : a.scheduledFor.localeCompare(b.scheduledFor);
      if (sort === "status") return a.status.localeCompare(b.status);
      const ca = customers.find((item) => item.id === a.customerId)?.name ?? "";
      const cb = customers.find((item) => item.id === b.customerId)?.name ?? "";
      return ca.localeCompare(cb);
    });
    return list;
  }, [
    source,
    customers,
    users,
    query,
    filter,
    sort,
    unassignedOnly,
    showHistory,
  ]);

  return (
    <>
      <Topbar
        title="Jobs"
        action={
          <Button onClick={() => setCreateOpen(true)}>
            <Icon name="plus" width={18} height={18} />
            <span className="hidden sm:inline">New Job</span>
          </Button>
        }
      />

      <div className="portal-content">
        <Card>
          <div className="flex flex-col gap-3 p-4 sm:p-5 border-b border-brand-ice/60">
            <div className="relative">
              <Icon
                name="search"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-steel"
                width={18}
                height={18}
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by job #, customer, address, or rep…"
                className="pl-10"
              />
            </div>
            {/* Below sm, six status pills plus a sort control don't fit in
                one row and wrap unpredictably — a pair of selects covers the
                same filtering in a fixed, predictable amount of space. */}
            <div className="grid grid-cols-2 gap-2 sm:hidden">
              <Select
                aria-label="Filter by status"
                value={filter}
                onChange={(e) => setFilter(e.target.value as StatusFilter)}
              >
                {filters.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
                <option value="active">Active</option>
              </Select>
              <Select
                aria-label="Sort by"
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
              >
                <option value="time">Sort: Time</option>
                <option value="customer">Sort: Customer</option>
                <option value="status">Sort: Status</option>
              </Select>
            </div>

            <div className="hidden flex-wrap items-center gap-2 sm:flex">
              {filters.map((f) => (
                <button
                  key={f.value}
                  onClick={() => setFilter(f.value)}
                  className={cn(
                    "min-h-11 px-3 rounded font-heading text-sm font-medium uppercase tracking-wide transition-colors",
                    filter === f.value
                      ? "bg-brand-blue text-white"
                      : "text-brand-steel border border-brand-ice hover:bg-brand-mist",
                  )}
                >
                  {f.label}
                </button>
              ))}
              <button
                onClick={() => setFilter("active")}
                className={cn(
                  "min-h-11 px-3 rounded font-heading text-sm font-medium uppercase tracking-wide transition-colors",
                  filter === "active"
                    ? "bg-brand-blue text-white"
                    : "text-brand-steel border border-brand-ice hover:bg-brand-mist",
                )}
              >
                Active
              </button>
              <div className="ml-auto flex items-center gap-2 text-sm text-brand-steel">
                <label htmlFor="sort">Sort</label>
                <select
                  id="sort"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                  className="min-h-11 rounded border border-brand-ice px-2 text-base text-brand-charcoal focus:outline-none focus:ring-2 focus:ring-brand-skyline/40 sm:text-sm"
                >
                  <option value="time">Time</option>
                  <option value="customer">Customer</option>
                  <option value="status">Status</option>
                </select>
              </div>
            </div>
            {includeLifetime && historyReady && (
              <p className="text-sm font-semibold">{history.jobs.length} lifetime completed jobs · <button type="button" className="text-brand-blue underline" onClick={() => { setPeriod("lifetime"); setFilter("complete"); }}>View completed history</button></p>
            )}
            {includeLifetime && !historyReady && (
              <div className="text-sm text-brand-steel">{history.key === historyKey && history.error ? <>{history.error} Showing the current dispatch window. <button type="button" className="text-brand-blue underline" onClick={() => setRetry(n => n + 1)}>Retry</button></> : "Loading lifetime completed jobs…"}</div>
            )}
            {showHistory && (
              <div className="flex flex-wrap items-end gap-3 border-t border-brand-ice pt-3">
                <label className="text-sm font-medium">Completed jobs
                  <Select value={period} onChange={(e) => setPeriod(e.target.value as "lifetime" | "range")}>
                    <option value="lifetime">Lifetime</option><option value="range">Date range</option>
                  </Select>
                </label>
                {period === "range" && <>
                  <label className="text-sm">From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
                  <label className="text-sm">Through<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
                </>}
                {historyReady && <p className="text-sm font-semibold">{history.jobs.length} completed jobs{query.trim() ? ` · ${jobs.length} matching search` : ""}</p>}
              </div>
            )}
          </div>

          {showHistory && !rangeValid ? (
            <p className="p-5 text-sm text-red-600">Choose a valid From and Through date.</p>
          ) : showHistory && history.key === historyKey && history.error ? (
            <div className="p-5 text-sm"><p>{history.error}</p><Button variant="secondary" onClick={() => setRetry((n) => n + 1)}>Retry</Button></div>
          ) : showHistory && !historyReady ? (
            <p className="p-5 text-sm text-brand-steel">Loading completed jobs…</p>
          ) : jobs.length === 0 ? (
            <EmptyState
              icon="search"
              title="No jobs match your filters"
              message="Try a different search term or clear the status filter."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block">
                <Table>
                  <THead>
                    <TH>Job</TH>
                    <TH>{showHistory ? "Completed date" : "Time"}</TH>
                    <TH>Customer</TH>
                    <TH>Driver</TH>
                    <TH>Truck</TH>
                    <TH>Dumpster</TH>
                    <TH>Status</TH>
                    <TH />
                  </THead>
                  <TBody>
                    {jobs.map((job) => {
                      const customer = customers.find(
                        (item) => item.id === job.customerId,
                      );
                      const driver = job.assignedDriverId
                        ? users.find((item) => item.id === job.assignedDriverId)
                        : null;
                      const truck = job.assignedTruckId
                        ? trucks.find((item) => item.id === job.assignedTruckId)
                        : null;
                      const dumpster = job.assignedDumpsterId
                        ? dumpsters.find(
                            (item) => item.id === job.assignedDumpsterId,
                          )
                        : null;
                      return (
                        <TR key={job.id}>
                          <TD className="font-semibold text-brand-charcoal">
                            {job.reference}{job.historicalSwapSourceJobId && <span className="ml-1 text-xs text-brand-steel">Past swap</span>}
                          </TD>
                          <TD className="whitespace-nowrap">
                            {showHistory ? `${pacificDate(completionDate(job))}${job.completionDateEstimated ? " (scheduled)" : ""}` : formatTime(job.scheduledFor)}
                          </TD>
                          <TD className="whitespace-nowrap">
                            {customer?.name}
                          </TD>
                          <TD className="whitespace-nowrap">
                            {driver?.fullName ?? "—"}
                          </TD>
                          <TD>{truck?.number ?? "—"}</TD>
                          <TD>{dumpster?.code ?? "—"}</TD>
                          <TD>
                            <JobStatusBadge status={job.status} dropOff={Boolean(openPlacementForJob(job, openPlacements))} />
                            <JobConfirmationBadge state={confirmations.get(job.id)} />
                          </TD>
                          <TD>
                            <Link
                              href={`/dispatcher/jobs/${job.id}`}
                              className="text-brand-blue hover:underline text-sm font-medium"
                            >
                              View
                            </Link>
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </Table>
              </div>

              {/* Mobile cards */}
              <ul className="md:hidden divide-y divide-brand-ice/50">
                {jobs.map((job) => {
                  const customer = customers.find(
                    (item) => item.id === job.customerId,
                  );
                  const driver = job.assignedDriverId
                    ? users.find((item) => item.id === job.assignedDriverId)
                    : null;
                  return (
                    <li key={job.id}>
                      <Link
                        href={`/dispatcher/jobs/${job.id}`}
                        className="flex items-start justify-between gap-3 p-4 hover:bg-brand-mist/70"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-brand-charcoal">
                              {job.reference}{job.historicalSwapSourceJobId && <span className="ml-1 text-xs text-brand-steel">Past swap</span>}
                            </span>
                            <span className="text-xs text-brand-silver">
                              {showHistory ? `${pacificDate(completionDate(job))}${job.completionDateEstimated ? " (scheduled)" : ""}` : formatTime(job.scheduledFor)}
                            </span>
                          </div>
                          <div className="text-sm text-brand-charcoal mt-0.5">
                            {customer?.name}
                          </div>
                          <div className="text-xs text-brand-silver truncate">
                            {job.address}
                          </div>
                          <div className="text-xs text-brand-steel mt-1">
                            {driver?.fullName ?? "Unassigned"}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <JobStatusBadge status={job.status} dropOff={Boolean(openPlacementForJob(job, openPlacements))} />
                          <JobConfirmationBadge state={confirmations.get(job.id)} />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {/*
            The loaded set is a window around today, not the whole history, so
            the footer says which span it covers — otherwise an owner looking
            for last quarter's job would read its absence as data loss.
          */}
          <ListFooter
            shown={jobs.length}
            loaded={source.length}
            total={needsHistory ? source.length : totals.jobs}
            noun="jobs"
            note={
              <>
                {filter !== "all" &&
                  `${jobStatusLabel[filter as JobStatus]} · `}
                {showHistory ? "By completion date. Legacy jobs without a completion timestamp use the scheduled date." : includeLifetime && historyReady ? "Lifetime completed jobs, overdue unfinished jobs, and the current dispatch window (last 30 days through next 90)." : "Current dispatch window: last 30 days through next 90, plus all overdue unfinished jobs. Choose Completed for lifetime history."}
              </>
            }
          />
        </Card>
      </div>

      <CreateJobModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </>
  );
}

function JobsPageShell() {
  return (
    <>
      <Topbar title="Jobs" />
      <div className="portal-content">
        <Card className="p-6 text-sm text-brand-steel">Loading jobs…</Card>
      </div>
    </>
  );
}
