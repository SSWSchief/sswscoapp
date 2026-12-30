import type { Job } from "./types";
import type { createClient } from "./supabase/client";
import type { JobRow } from "./supabase/database.types";
import { pacificDate, pacificDayEnd, pacificDayStart } from "./time-clock";

/** Days of finished work kept loaded — covers the Reports default lookback. */
const DAYS_BEHIND = 30;
/** Days of scheduled work kept loaded, for dispatch and drivers' upcoming. */
const DAYS_AHEAD = 90;

/**
 * The span of jobs the app keeps in memory.
 *
 * The recent scheduling window is bounded; overdue unfinished jobs are also
 * loaded separately so they remain visible until resolved. It was previously the fifty oldest jobs ever scheduled
 * — no date bound at all — which meant that once the company had run fifty
 * jobs, "today" fell outside the loaded set and the dashboard reported no work
 * while trucks were rolling. Anchoring the window to now instead of to the
 * start of history keeps today present no matter how much history accumulates.
 *
 * Older work is still reachable: a job opened directly by URL is fetched on its
 * own, and Reports exports query the database over the requested range rather
 * than this array.
 */
export function loadedJobWindow(now: Date | string = new Date()) {
  const at = typeof now === "string" ? Date.parse(now) : now.getTime();
  return {
    start: pacificDayStart(pacificDate(new Date(at - DAYS_BEHIND * 86400000))),
    end: pacificDayEnd(pacificDate(new Date(at + DAYS_AHEAD * 86400000))),
  };
}

/**
 * Unfinished work must never disappear just because the scheduled date ages
 * out of the rolling dispatch window. Query it separately, so even a large
 * overdue backlog cannot crowd today's jobs out of the recent-window cap.
 */
export async function loadOverdueUnfinishedJobs(
  db: ReturnType<typeof createClient>,
  windowStart: string,
): Promise<JobRow[]> {
  const rows: JobRow[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const result = await db.from("jobs")
      .select("*")
      .is("deleted_at", null)
      .is("archived_at", null)
      .lt("scheduled_for", windowStart)
      .in("status", ["pending", "en_route", "arrived"])
      .order("scheduled_for")
      .order("id")
      .range(offset, offset + pageSize - 1);
    if (result.error) throw result.error;
    const page = result.data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export type DriverJobWindow = "today" | "upcoming";

export function jobsForPacificDay(
  jobs: Job[],
  date: Date | string = new Date(),
) {
  const day = pacificDate(date);
  return jobs.filter((job) => pacificDate(job.scheduledFor) === day);
}

export function driverJobsForWindow(
  jobs: Job[],
  driverId: string,
  window: DriverJobWindow,
  now: Date | string = new Date(),
) {
  const day = pacificDate(now);
  return jobs
    .filter(
      (job) =>
        job.assignedDriverId === driverId &&
        job.status !== "cancelled" &&
        (window === "today"
          ? pacificDate(job.scheduledFor) === day
          : pacificDate(job.scheduledFor) > day),
    )
    .sort(
      (a, b) =>
        a.scheduledFor.localeCompare(b.scheduledFor) ||
        a.reference.localeCompare(b.reference),
    );
}

/**
 * Job forms take a date and a time as separate controls. Chrome's combined
 * datetime picker on Windows ignores its time column until a date has been
 * chosen, which dispatch read as a broken time bar; a separate time field with
 * a working default does not.
 */
export const DEFAULT_JOB_TIME = "08:00";

/** An ISO instant as the browser-local date and time the two controls show. */
export function localDateTimeParts(iso: string) {
  const at = new Date(iso);
  const local = new Date(at.getTime() - at.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

/** The two controls back as a local "YYYY-MM-DDTHH:mm", or "" with no date. */
export function joinLocalDateTime(date: string, time: string) {
  return date ? `${date}T${time || DEFAULT_JOB_TIME}` : "";
}
