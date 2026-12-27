import { createClient } from "@/lib/supabase/client";
import { mapJob } from "@/lib/supabase/mappers";
import type { JobRow } from "@/lib/supabase/database.types";
import type { Job } from "@/lib/types";
import { pacificDayStart, pacificDayEnd } from "@/lib/time-clock";

export function completionDate(job: Job) {
  return job.timeline.find((event) => event.type === "completed")?.at ?? job.scheduledFor;
}

export async function loadCompletedJobHistory(from?: string, to?: string): Promise<Job[]> {
  const db = createClient();
  const result: Job[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const page = await db.rpc("completed_job_history", {
      from_at: from ? pacificDayStart(from) : null,
      through_at: to ? pacificDayEnd(to) : null,
    }).order("completed_at", { ascending: false }).order("job_id").range(offset, offset + pageSize - 1);
    if (page.error) throw page.error;
    const rows = page.data ?? [];
    for (const row of rows) result.push({
      ...mapJob(row.job as unknown as JobRow),
      timeline: [{ type: "completed", at: row.completed_at }],
      completionDateEstimated: row.estimated_date,
    });
    if (rows.length < pageSize) return result;
  }
}
