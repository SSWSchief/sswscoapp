import { createAdminClient } from "@/lib/supabase/admin";
import { mapPaidTimeAdjustment, mapTimeCorrection, mapTimeEntry } from "@/lib/supabase/mappers";
import {
  applyTimeCorrections,
  pacificDate,
  pacificDayEnd,
  pacificDayStart,
  summarizeRange,
  summarizeTime,
} from "@/lib/time-clock";

const dayMs = 86_400_000;

export function staffHoursRange(params: URLSearchParams, now = new Date()) {
  const today = pacificDate(now);
  const from = params.get("from") ?? pacificDate(new Date(now.getTime() - 6 * dayMs));
  const through = params.get("through") ?? today;
  const dates = [from, through].map((day) => Date.parse(day + "T12:00:00Z"));
  if (dates.some((date, index) => !Number.isFinite(date) ||
      new Date(date).toISOString().slice(0, 10) !== [from, through][index]) ||
      from > through || through > today || dates[1] - dates[0] >= 31 * dayMs) return null;
  return { from, through, now, today };
}

async function readPages<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const pageSize = 500;
  const rows: T[] = [];
  for (;;) {
    const page = await read(rows.length, rows.length + pageSize - 1);
    if (page.error || !page.data) throw new Error("Staff hours data unavailable.");
    rows.push(...page.data);
    if (page.data.length < pageSize) return rows;
  }
}

export async function readStaffHours(range: NonNullable<ReturnType<typeof staffHoursRange>>) {
  const { from, through, now, today } = range;
  const db = createAdminClient();
  const start = pacificDayStart(from);
  const end = pacificDayEnd(through);
  const [staff, punches, corrections, adjustments] = await Promise.all([
    readPages((first, last) => db.from("users").select("id,full_name,role,business_development")
      .eq("status", "active").is("deleted_at", null)
      .in("role", ["driver", "dispatcher", "office", "management"])
      .or("role.neq.management,management_clock_enabled.eq.true")
      .order("full_name").order("id").range(first, last)),
    readPages((first, last) => db.from("time_entries").select("*")
      .gte("occurred_at", start).lt("occurred_at", end)
      .order("id").range(first, last)),
    readPages((first, last) => db.from("time_entry_corrections").select("*")
      .is("superseded_at", null).gte("replacement_at", start).lt("replacement_at", end)
      .order("id").range(first, last)),
    readPages((first, last) => db.from("paid_time_adjustments").select("*")
      .gte("work_date", from).lte("work_date", through).is("voided_at", null)
      .order("id").range(first, last)),
  ]);
  const recorded = punches.map(mapTimeEntry);
  const entries = applyTimeCorrections(recorded, corrections.map(mapTimeCorrection));
  const paidByUser = new Map<string, Map<string, number>>();
  for (const adjustment of adjustments.map(mapPaidTimeAdjustment)) {
    const days = paidByUser.get(adjustment.userId) ?? new Map<string, number>();
    days.set(adjustment.workDate, (days.get(adjustment.workDate) ?? 0) + adjustment.paidMinutes);
    paidByUser.set(adjustment.userId, days);
  }

  return {
    from, through, today,
    staff: staff.map((person) => {
      const paid = paidByUser.get(person.id);
      const { days, totalSeconds } = summarizeRange(person.id, entries, from, through);
      return {
        name: person.full_name,
        group: person.role === "management" ? "Management" : person.business_development ? "Business Development" :
          person.role === "driver" ? "Drivers" : "Dispatch & Office",
        phase: through === today ? summarizeTime(person.id, recorded, now).phase : null,
        totalSeconds,
        paidMinutes: [...(paid?.values() ?? [])].reduce((sum, minutes) => sum + minutes, 0),
        days: days.filter((day) => day.entryCount > 0 || paid?.has(day.day)).map((day) => ({
          day: day.day, firstIn: day.firstIn, lastOut: day.lastOut,
          workedSeconds: day.workedSeconds, paidMinutes: paid?.get(day.day) ?? 0, open: day.open,
        })),
      };
    }),
  };
}
