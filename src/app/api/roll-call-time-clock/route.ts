import { createClient } from "@supabase/supabase-js";
import { readStaffHours, staffHoursRange } from "@/lib/roll-call-staff-hours";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const rollCallUrl = "https://biydqavlejwzwzkdenpi.supabase.co";
// This public project key grants only the Row Level Security access of the
// verified Roll Call user. Overwatch's secret stays on the Overwatch server.
const rollCallKey = "sb_publishable_N--13rpvyaRxGc24JJTdXg_Pfw6K-0e";
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function clock(request: Request, write: boolean) {
  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer ([\w.-]{1,8192})$/)?.[1];
  if (!token) return reply({ message: "Sign in to Roll Call." }, 401);

  let punch: "clock_in" | "clock_out" | "break_start" | "break_end" | null = null;
  let expectedEntry: string | null = null;
  if (write) {
    const body = await request.json().catch(() => null);
    if (!body || !["clock_in", "clock_out", "break_start", "break_end"].includes(body.punch) ||
        !(body.expectedEntry === null ||
          (typeof body.expectedEntry === "string" && body.expectedEntry.length <= 128))) {
      return reply({ message: "Choose a valid clock action." }, 400);
    }
    punch = body.punch;
    expectedEntry = body.expectedEntry;
  }

  try {
    const rollCall = createClient(rollCallUrl, rollCallKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: { Authorization: "Bearer " + token },
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(3000) }),
      },
    });
    const identity = await rollCall.auth.getUser(token);
    if (identity.error && (!identity.error.status || identity.error.status >= 500)) {
      return reply({ message: "Roll Call sign-in verification is unavailable." }, 503);
    }
    const user = identity.data.user;
    if (!user?.email_confirmed_at || !uuid.test(user.id)) {
      return reply({ message: "Sign in to Roll Call with a verified account." }, 401);
    }
    const member = await rollCall.from("roll_call_members").select("user_id,role")
      .eq("user_id", user.id).eq("active", true).maybeSingle();
    if (member.error) return reply({ message: "Roll Call membership is unavailable." }, 503);
    if (!member.data) return reply({ message: "An active Roll Call account is required." }, 403);

    const params = new URL(request.url).searchParams;
    if (!write && params.get("view") === "staff") {
      if (member.data.role !== "admin") return reply({ message: "Management access required." }, 403);
      const range = staffHoursRange(params);
      if (!range) return reply({ message: "Choose an available date range of up to 31 days." }, 400);
      return reply(await readStaffHours(range));
    }

    const result = await createAdminClient().rpc("roll_call_time_clock", {
      roll_call_user: user.id,
      punch,
      expected_entry: expectedEntry,
    });
    if (result.error?.code === "40001" || result.error?.message.startsWith("Invalid time event")) {
      return reply({ message: "Your clock changed. Check its current status before trying again." }, 409);
    }
    if (result.error) return reply({ message: "The time clock is temporarily unavailable." }, 503);
    if (result.data === null) return reply({ message: "Your account is waiting for a time clock link. Contact management." }, 403);
    return reply({ clock: result.data });
  } catch {
    return reply({ message: "The time clock is temporarily unavailable." }, 503);
  }
}

export const GET = (request: Request) => clock(request, false);
export const POST = (request: Request) => clock(request, true);
