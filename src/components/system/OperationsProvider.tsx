"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { changesCustomerDetails, confirmJobInBackground } from "@/lib/job-confirmations/client";
import {
  mapAbsence,
  mapActivity,
  mapContainerPlacement,
  mapCustomer,
  mapDisposalTicket,
  mapVendor,
  mapDumpster,
  mapJob,
  mapJobNote,
  mapNotification,
  mapTimeCorrection,
  mapTimeEntry,
  mapTimeRequest,
  mapTruck,
  mapUser,
} from "@/lib/supabase/mappers";
import {
  applyTimeCorrections,
  pacificDate,
  pacificDayStart,
} from "@/lib/time-clock";
import { attachAvatarUrls } from "@/lib/supabase/avatar-urls";
import { mutationErrorMessage } from "@/lib/mutation-errors";
import { loadedJobWindow, loadOverdueUnfinishedJobs } from "@/lib/job-dates";
import type {
  AccessRole,
  AbsenceEvent,
  AppNotification,
  ContainerPlacement,
  Customer,
  DisposalTicket,
  Vendor,
  Dumpster,
  DumpsterSize,
  Job,
  JobActivity,
  JobNote,
  JobStatus,
  PermissionKey,
  ServiceType,
  TimeEntry,
  TimeEntryCorrection,
  TimeEntryType,
  TimeRequest,
  Truck,
  User,
  UserRole,
} from "@/lib/types";
import type {
  CorrectionRow,
  ContainerPlacementRow,
  CustomerRow,
  DisposalTicketRow,
  VendorRow,
  DumpsterRow,
  JobActivityRow,
  JobEventRow,
  JobNoteRow,
  JobPhotoRow,
  JobRow,
  NotificationRow,
  TimeEntryRow,
  TimeRequestRow,
  TruckRow,
  UserRow,
  AbsenceRow,
} from "@/lib/supabase/database.types";
import {
  coreDomainsForPath,
  coreTableDomain,
  detailEmployeeId,
  detailJobId,
  detailTruckId,
  type CoreDomain,
} from "@/lib/operations/route-domains";
import { log } from "@/lib/logger";
import { requestNotificationDelivery } from "@/lib/push/notify-client";
import { apiErrorMessage } from "@/lib/client-api";
import {
  canAttemptOperation,
  operationErrorContext,
  type OperationsConnectionState,
} from "@/lib/operations/connection-policy";

/**
 * Row caps for the two shapes of list the app loads. Both are far above what
 * this company holds today, so the caps are a backstop rather than a working
 * limit — and every capped list reports its true total alongside, so reaching
 * one is visible instead of silent.
 */
const JOB_WINDOW_LIMIT = 1000;
const DIRECTORY_LIMIT = 500;

export type MutationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };
interface State {
  jobs: Job[];
  /** Which record was explicitly fetched for the current detail route. */
  jobDetailLoad: { id: string; status: "ready" | "missing" | "error" } | null;
  notifications: AppNotification[];
  activities: JobActivity[];
  users: User[];
  customers: Customer[];
  vendors: Vendor[];
  trucks: Truck[];
  dumpsters: Dumpster[];
  jobNotes: JobNote[];
  disposalTickets: DisposalTicket[];
  openPlacements: ContainerPlacement[];
  /** The signed-in person's own punches over the last fortnight. */
  myRecentTimeEntries: TimeEntry[];
  timeEntries: TimeEntry[];
  timeEntryCorrections: TimeEntryCorrection[];
  timeRequests: TimeRequest[];
  absenceEvents: AbsenceEvent[];
  protectedAdministratorIds: string[];
  /**
   * Rows matching each list's query, which is not the same as the rows loaded.
   * Screens report both so a capped list reads as a capped list rather than as
   * the company's entire records.
   */
  totals: {
    jobs: number;
    customers: number;
    users: number;
    vendors: number;
  };
}
const emptyState: State = {
  jobs: [],
  jobDetailLoad: null,
  notifications: [],
  activities: [],
  users: [],
  customers: [],
  vendors: [],
  trucks: [],
  dumpsters: [],
  jobNotes: [],
  disposalTickets: [],
  openPlacements: [],
  myRecentTimeEntries: [],
  timeEntries: [],
  timeEntryCorrections: [],
  timeRequests: [],
  absenceEvents: [],
  protectedAdministratorIds: [],
  totals: { jobs: 0, customers: 0, users: 0, vendors: 0 },
};
interface CreateJobInput {
  /** An existing customer, or "" when the name below is being typed instead. */
  customerId: string;
  /** A customer typed straight into the job form; resolved or created server-side. */
  customerName: string;
  salesRepId: string | null;
  address: string;
  phone: string;
  serviceType: ServiceType;
  dumpsterSize: DumpsterSize;
  assignedDriverId: string | null;
  assignedTruckId: string | null;
  assignedDumpsterId: string | null;
  scheduledFor: string;
  expectedPickupAt: string;
  notes: string;
  trafficInstructions: string;
}
interface CustomerInput {
  name: string;
  phone: string;
  email: string;
  address: string;
  billingContactName: string;
  billingEmail: string;
  billingAddressLine1: string;
  billingAddressLine2: string;
  billingCity: string;
  billingState: string;
  billingPostalCode: string;
  billingCountry: "US";
  group?: Customer["group"];
}
interface VendorInput {
  name: string;
  category: string;
  phone: string;
  email: string;
  notes: string;
}
interface TruckInput {
  number: string;
  type: string;
  status: Truck["status"];
  licensePlate: string;
  assignedDriverId: string | null;
  notes: string;
}
interface DumpsterInput {
  code: string;
  size: Dumpster["size"];
  status: Dumpster["status"];
  type: string;
  airTagId: string | null;
  currentLocation: string;
  notes: string;
}
interface TimeRequestInput {
  kind: "edit_time" | "pto";
  requestedFor: string;
  hours: number;
  reason: string;
  targetEntryId?: string | null;
  requestedEntryType?: TimeEntryType | null;
  requestedAt?: string | null;
}

interface Value extends State {
  hydrated: boolean;
  connected: boolean;
  connectionState: OperationsConnectionState;
  connectionMessage: string | null;
  canMutate: boolean;
  currentUser: User | null;
  refresh: () => Promise<void>;
  createJob: (input: CreateJobInput) => Promise<MutationResult<Job>>;
  createSwap: (
    sourceJobId: string,
    input: Pick<CreateJobInput, "scheduledFor" | "expectedPickupAt" | "assignedDriverId" | "assignedTruckId" | "notes"> & { assignedDumpsterId: string },
  ) => Promise<MutationResult<Job>>;
  recordHistoricalSwap: (sourceJobId: string, replacementId: string, completedOn: string, reason: string) => Promise<MutationResult<Job>>;
  updateJob: (
    id: string,
    input: CreateJobInput,
  ) => Promise<MutationResult<void>>;
  updateJobStatus: (
    id: string,
    status: JobStatus,
  ) => Promise<MutationResult<void>>;
  completeJobAsDispatcher: (
    id: string,
    reason?: string,
  ) => Promise<MutationResult<Job>>;
  /** Office override: steps a job forward to `status` in one tap; a reason is optional. */
  advanceJobAsDispatcher: (
    id: string,
    status: "en_route" | "arrived" | "complete",
    reason?: string,
  ) => Promise<MutationResult<Job>>;
  correctCompletedJob: (
    id: string,
    dumpsterId: string,
    reason: string,
    pickupAt?: string | null,
  ) => Promise<MutationResult<Job>>;
  cancelJob: (id: string, reason: string) => Promise<MutationResult<Job>>;
  archiveCancelledJob: (id: string, reason: string) => Promise<MutationResult<Job>>;
  setJobPickupPlan: (id: string, pickupAt: string | null) => Promise<MutationResult<Job>>;
  logDryRun: (id: string, reason: string) => Promise<MutationResult<void>>;
  recordDisposalTicket: (
    jobId: string,
    input: {
      netWeightLbs: number;
      ticketNumber?: string;
      vendorId?: string | null;
      grossWeightLbs?: number | null;
      tareWeightLbs?: number | null;
      weighedAt?: string | null;
      notes?: string;
      disposalFeeCents?: number | null;
      disposalSiteId?: string | null;
    },
  ) => Promise<MutationResult<DisposalTicket>>;
  assignDriver: (
    jobId: string,
    driverId: string,
  ) => Promise<MutationResult<Job>>;
  acknowledgeNotification: (id: string) => Promise<MutationResult<void>>;
  acknowledgeAll: (recipient: string) => Promise<MutationResult<void>>;
  notificationsFor: (recipient: string) => AppNotification[];
  setUserAccessRole: (
    id: string,
    role: AccessRole,
  ) => Promise<MutationResult<void>>;
  setPermissionOverride: (
    id: string,
    key: PermissionKey,
    value: boolean,
  ) => Promise<MutationResult<void>>;
  resetPermissionOverrides: (id: string) => Promise<MutationResult<void>>;
  updateEmployeeDetails: (
    id: string,
    input: {
      employeeId?: string;
      fullName?: string;
      email?: string;
      phone?: string;
      role?: UserRole;
    },
  ) => Promise<MutationResult<void>>;
  recordTimeEntry: (type: TimeEntryType) => Promise<MutationResult<TimeEntry>>;
  createTimeRequest: (input: TimeRequestInput) => Promise<MutationResult<void>>;
  reviewTimeRequest: (
    id: string,
    decision: "approved" | "denied",
  ) => Promise<MutationResult<void>>;
  adjustPtoBalance: (id: string, deltaHours: number, reason: string) => Promise<MutationResult<void>>;
  uploadJobPhotos: (
    jobId: string,
    files: File[],
  ) => Promise<MutationResult<void>>;
  addJobNote: (jobId: string, body: string) => Promise<MutationResult<void>>;
  saveCustomer: (
    input: CustomerInput,
    id?: string,
  ) => Promise<MutationResult<void>>;
  deactivateCustomer: (id: string) => Promise<MutationResult<void>>;
  saveVendor: (input: VendorInput, id?: string) => Promise<MutationResult<void>>;
  deactivateVendor: (id: string) => Promise<MutationResult<void>>;
  saveTruck: (input: TruckInput, id?: string) => Promise<MutationResult<void>>;
  saveDumpster: (
    input: DumpsterInput,
    id?: string,
  ) => Promise<MutationResult<void>>;
}
const Context = React.createContext<Value | null>(null);
/**
 * A rejected write, in words the person in front of the screen can act on.
 *
 * The translation lives in `mutationErrorMessage`: the messages this schema
 * raises on purpose are passed through, and Postgres's own — constraint names,
 * policy names, SQLSTATEs — become sentences. Every mutation below returns
 * through here, so a toast anywhere in either portal gets the same treatment.
 */
function failure(error: unknown): MutationResult<never> {
  return { ok: false, error: mutationErrorMessage(error) };
}

export function OperationsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const currentPath = React.useRef(pathname);
  currentPath.current = pathname;
  const activeDomains = React.useMemo(
    () => coreDomainsForPath(pathname),
    [pathname],
  );
  const activeJobId = React.useMemo(() => detailJobId(pathname), [pathname]);
  const activeEmployeeId = React.useMemo(
    () => detailEmployeeId(pathname),
    [pathname],
  );
  const activeTruckId = React.useMemo(
    () => detailTruckId(pathname),
    [pathname],
  );
  const [state, setState] = React.useState<State>(emptyState);
  const [connectionState, setConnectionState] =
    React.useState<OperationsConnectionState>("loading");
  const [connectionMessage, setConnectionMessage] = React.useState<
    string | null
  >(null);
  const [currentUser, setCurrentUser] = React.useState<User | null>(null);
  const loaded = React.useRef(false);
  const refresh = React.useCallback(
    async (requestedDomains?: ReadonlySet<CoreDomain>) => {
      const domains = requestedDomains ?? activeDomains;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setConnectionState(loaded.current ? "stale" : "offline");
        setConnectionMessage(
          "Offline. Operational changes are disabled until connectivity returns.",
        );
        return;
      }
      const started = Date.now();
      try {
        const db = createClient();
        const auth = await db.auth.getUser();
        if (auth.error?.name === "AuthSessionMissingError" || !auth.data.user) {
          setCurrentUser(null);
          setConnectionState("unauthorized");
          setConnectionMessage("Sign in to access operations data.");
          return;
        }
        if (auth.error) throw auth.error;
        const profileResult = await db
          .from("users")
          .select("*")
          .eq("auth_user_id", auth.data.user.id)
          .eq("status", "active")
          .is("deleted_at", null)
          .maybeSingle();
        if (profileResult.error) throw profileResult.error;
        if (!profileResult.data) {
          setCurrentUser(null);
          setConnectionState("unauthorized");
          setConnectionMessage(
            "Your account is not linked to an active employee profile.",
          );
          return;
        }
        let profile = mapUser(profileResult.data as UserRow);
        const patch: Partial<State> = {};
        // How many rows exist behind each capped list, so a screen can say so
        // instead of presenting the slice it received as the whole table.
        const totals: Partial<State["totals"]> = {};
        let users: User[] = [profile];
        if (domains.has("people")) {
          const [result, detail, protectedAdministrators, removed] = await Promise.all([
            db
              .from("users")
              .select("*", { count: "exact" })
              .is("deleted_at", null)
              .order("full_name")
              .limit(DIRECTORY_LIMIT),
            activeEmployeeId
              ? db
                  .from("users")
                  .select("*")
                  .eq("id", activeEmployeeId)
                  .is("deleted_at", null)
                  .maybeSingle()
              : Promise.resolve({ data: null, error: null }),
            db.rpc("list_protected_administrator_ids"),
            // Deleted employees who did work: kept only so history shows
            // their name. Flagged `removed` and filtered out of every list.
            db
              .from("users")
              .select("*")
              .not("deleted_at", "is", null)
              .limit(DIRECTORY_LIMIT),
          ]);
          if (result.error) throw result.error;
          const rows = result.data as UserRow[];
          for (const row of (removed.error ? [] : removed.data ?? []) as UserRow[])
            if (!rows.some((existing) => existing.id === row.id)) rows.push(row);
          const detailRow = detail.data as UserRow | null;
          if (detailRow && !rows.some((row) => row.id === detailRow.id))
            rows.push(detailRow);
          // Signed once for the whole directory rather than per avatar on
          // screen: the same person appears in the roster, the job detail, and
          // the account menu, and each of those would otherwise sign their own.
          users = await attachAvatarUrls(db, rows.map(mapUser));
          patch.users = users;
          totals.users = result.count ?? users.length;
          patch.protectedAdministratorIds = (
            (protectedAdministrators.data ?? []) as { user_id: string }[]
          ).map((row) => row.user_id);
        }
        let jobs: Job[] = [];
        if (domains.has("jobs")) {
          // Bounded by date rather than by row count alone. Ascending order
          // inside the window means that if the cap is ever reached it drops
          // the furthest-out scheduling, never today's work.
          const jobWindow = loadedJobWindow();
          const jobsQuery = db
            .from("jobs")
            .select("*", { count: "exact" })
            .is("deleted_at", null)
            .is("archived_at", null)
            .gte("scheduled_for", jobWindow.start)
            .lt("scheduled_for", jobWindow.end)
            .order("scheduled_for")
            .limit(JOB_WINDOW_LIMIT);
          const jobDetailQuery = activeJobId
            ? db
                .from("jobs")
                .select("*")
                .eq("id", activeJobId)
                .is("deleted_at", null)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null });
          const photosQuery = activeJobId
            ? db
                .from("job_photos")
                .select("*")
                .eq("job_id", activeJobId)
                .limit(50)
            : Promise.resolve({ data: [], error: null });
          const eventsQuery = activeJobId
            ? db
                .from("job_events")
                .select("*")
                .eq("job_id", activeJobId)
                .order("created_at")
                .limit(50)
            : Promise.resolve({ data: [], error: null });
          const notesQuery = activeJobId
            ? db
                .from("job_notes")
                .select("*")
                .eq("job_id", activeJobId)
                .order("created_at")
                .limit(50)
            : Promise.resolve({ data: [], error: null });
          const ticketsQuery = activeJobId
            ? db
                .from("disposal_tickets")
                .select("*")
                .eq("job_id", activeJobId)
                .limit(5)
            : Promise.resolve({ data: [], error: null });
          const activitiesQuery = db
            .from("job_activities")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(50);
          const [jr, overdue, detail, pr, er, noter, ar, tr] = await Promise.all([
            jobsQuery,
            loadOverdueUnfinishedJobs(db, jobWindow.start),
            jobDetailQuery,
            photosQuery,
            eventsQuery,
            notesQuery,
            activitiesQuery,
            ticketsQuery,
          ]);
          // The jobs list is the essential read. Detail panels are advisory:
          // a missing photo, note, event, or ticket must not make the whole
          // operations screen stale or block a new server-validated action.
          if (jr.error) throw jr.error;
          const photos = (pr.data ?? []) as JobPhotoRow[];
          await Promise.all(
            photos.map(async (photo) => {
              if (!photo.storage_path) return;
              const signed = await db.storage
                .from("job-photos")
                .createSignedUrl(photo.storage_path, 3600);
              if (signed.data?.signedUrl) photo.url = signed.data.signedUrl;
            }),
          );
          const currentRows = (jr.data ?? []) as JobRow[];
          const rows = [...new Map([...currentRows, ...overdue].map(row => [row.id, row])).values()];
          const detailRow = detail.error ? null : (detail.data as JobRow | null);
          patch.jobDetailLoad = activeJobId ? {
            id: activeJobId,
            status: detail.error ? "error" : detailRow ? "ready" : "missing",
          } : null;
          if (detailRow && !rows.some((row) => row.id === detailRow.id))
            rows.push(detailRow);
          // Older jobs can belong to a chain outside the scheduling window.
          if (detailRow) {
            const rootId = detailRow.swap_root_job_id ?? detailRow.id;
            const [family, root] = await Promise.all([
              db.from("jobs").select("*").eq("swap_root_job_id", rootId).is("deleted_at", null).order("scheduled_for"),
              db.from("jobs").select("*").eq("id", rootId).is("deleted_at", null).maybeSingle(),
            ]);
            for (const related of [...(family.data ?? []), ...(root.data ? [root.data] : [])] as JobRow[]) {
              if (!rows.some((row) => row.id === related.id)) rows.push(related);
            }
          }
          jobs = rows.map((row) =>
            mapJob(row, photos, (er.data ?? []) as JobEventRow[]),
          );
          const names = new Map(users.map((user) => [user.id, user.fullName]));
          patch.jobs = jobs;
          totals.jobs = (jr.count ?? currentRows.length) + overdue.length;
          patch.activities = ((ar.data ?? []) as JobActivityRow[]).map(
            mapActivity,
          );
          patch.jobNotes = ((noter.data ?? []) as JobNoteRow[]).map((row) =>
            mapJobNote(row, names.get(row.author_id)),
          );
          patch.disposalTickets = ((tr.data ?? []) as DisposalTicketRow[]).map(
            mapDisposalTicket,
          );
        }
        if (domains.has("notifications")) {
          const result = await db
            .from("notifications")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(50);
          if (result.error) throw result.error;
          patch.notifications = (result.data as NotificationRow[]).map(
            mapNotification,
          );
        }
        if (domains.has("customers")) {
          const [result, activeCounts] = await Promise.all([
            db
              .from("customers")
              .select("*", { count: "exact" })
              .is("deleted_at", null)
              .order("name")
              .limit(DIRECTORY_LIMIT),
            db.rpc("customer_active_job_counts"),
          ]);
          if (result.error) throw result.error;
          const counts = new Map(
            (activeCounts.data ?? []).map((row) => [
              row.customer_id,
              Number(row.active_jobs),
            ]),
          );
          patch.customers = (result.data as CustomerRow[]).map((row) =>
            mapCustomer(row, counts.get(row.id) ?? 0),
          );
          totals.customers = result.count ?? patch.customers.length;
        }
        if (domains.has("vendors")) {
          const result = await db
            .from("vendors")
            .select("*", { count: "exact" })
            .is("deleted_at", null)
            .order("name")
            .limit(DIRECTORY_LIMIT);
          if (result.error) throw result.error;
          patch.vendors = (result.data as VendorRow[]).map(mapVendor);
          totals.vendors = result.count ?? patch.vendors.length;
        }
        if (domains.has("fleet")) {
          const [trucks, truckDetail, dumpsters, placements] = await Promise.all([
            db
              .from("trucks")
              .select("*")
              .is("deleted_at", null)
              .order("number")
              .limit(50),
            activeTruckId
              ? db
                  .from("trucks")
                  .select("*")
                  .eq("id", activeTruckId)
                  .is("deleted_at", null)
                  .maybeSingle()
              : Promise.resolve({ data: null, error: null }),
            db
              .from("dumpsters")
              .select("*")
              .is("deleted_at", null)
              .order("code")
              .limit(50),
            // Only the open spans: a closed rental is history, and dispatch
            // asks this table exactly one question -- what is still out.
            db
              .from("container_placements")
              .select("*")
              .is("retrieved_at", null)
              .order("delivered_at")
              .limit(100),
          ]);
          if (trucks.error || truckDetail.error || dumpsters.error || placements.error)
            throw trucks.error ?? truckDetail.error ?? dumpsters.error ?? placements.error;
          patch.openPlacements = (
            (placements.data ?? []) as ContainerPlacementRow[]
          ).map(mapContainerPlacement);
          const truckRows = trucks.data as TruckRow[];
          const detailRow = truckDetail.data as TruckRow | null;
          if (detailRow && !truckRows.some((row) => row.id === detailRow.id))
            truckRows.push(detailRow);
          patch.trucks = truckRows.map(mapTruck);
          patch.dumpsters = (dumpsters.data as DumpsterRow[]).map(mapDumpster);
        }
        if (domains.has("time")) {
          // Scoped to the current Pacific day rather than a flat row cap. Every
          // view built on these entries summarises today, and a bare `limit`
          // silently drops whoever punched in earliest once enough people are
          // on the clock — which adding dispatch and office staff does. The
          // remaining limit is a runaway guard, not a working constraint.
          const dayStart = pacificDayStart(pacificDate(new Date()));
          // The shared query above is scoped to today for everyone on the
          // clock. Correcting a punch needs the opposite shape: one person,
          // several days back — a mistake is usually noticed the next morning,
          // and until this existed there was no way to reach yesterday at all.
          const fortnightAgo = new Date(
            Date.now() - 14 * 86_400_000,
          ).toISOString();
          const [entries, corrections, requests, absences, mine] =
            await Promise.all([
            db
              .from("time_entries")
              .select("*")
              .gte("occurred_at", dayStart)
              .order("occurred_at", { ascending: false })
              .limit(500),
            db
              .from("time_entry_corrections")
              .select("*")
              .is("superseded_at", null)
              .order("created_at", { ascending: false })
              .limit(500),
            db
              .from("time_requests")
              .select("*")
              .order("created_at", { ascending: false })
              .limit(50),
            // Newest first: ascending with a cap would keep the oldest 50 and
            // drop every absence logged after them from the calendar.
            db
              .from("absence_events")
              .select("*")
              .order("event_date", { ascending: false })
              .limit(500),
            db
              .from("time_entries")
              .select("*")
              .eq("user_id", profile.id)
              .gte("occurred_at", fortnightAgo)
              .order("occurred_at", { ascending: false })
              .limit(200),
          ]);
          const error = [entries, corrections, requests, absences, mine].find(
            (result) => result.error,
          )?.error;
          if (error) throw error;
          const mappedCorrections = (corrections.data as CorrectionRow[]).map(
            mapTimeCorrection,
          );
          patch.timeEntryCorrections = mappedCorrections;
          patch.timeEntries = applyTimeCorrections(
            (entries.data as TimeEntryRow[]).map(mapTimeEntry),
            mappedCorrections,
          );
          patch.timeRequests = (requests.data as TimeRequestRow[]).map(
            mapTimeRequest,
          );
          patch.absenceEvents = (absences.data as AbsenceRow[]).map(mapAbsence).reverse();
          patch.myRecentTimeEntries = applyTimeCorrections(
            ((mine.data ?? []) as TimeEntryRow[]).map(mapTimeEntry),
            mappedCorrections,
          ).filter((entry) => entry.userId === profile.id);
        }
        // The signed-in profile is loaded by its own query, so it needs the
        // same treatment — reused from the directory's cache when that ran.
        const fromDirectory = domains.has("people")
          ? users.find((user) => user.id === profile.id)
          : undefined;
        profile =
          fromDirectory ?? (await attachAvatarUrls(db, [profile]))[0];
        // An older list refresh must not overwrite the newly loaded detail.
        if (currentPath.current !== pathname) return;
        setState((previous) => ({
          ...previous,
          ...patch,
          totals: { ...previous.totals, ...totals },
        }));
        setCurrentUser(profile);
        loaded.current = true;
        setConnectionState("ready");
        setConnectionMessage(null);
        log("info", "operations_refresh_complete", {
          domains: [...domains],
          durationMs: Date.now() - started,
        });
      } catch (error) {
        if (currentPath.current !== pathname) return;
        log("error", "operations_refresh_failed", {
          ...operationErrorContext(error),
          domains: [...domains],
          durationMs: Date.now() - started,
        });
        setConnectionState(loaded.current ? "stale" : "error");
        setConnectionMessage(
          loaded.current
            ? "Some live data is temporarily unavailable. Showing the last loaded records; changes will still be confirmed by the server."
            : "Operations data could not be loaded.",
        );
      }
    },
    [activeDomains, activeEmployeeId, activeJobId, activeTruckId, pathname],
  );
  React.useEffect(() => {
    void refresh();
    const online = () => void refresh();
    const offline = () => {
      setConnectionState(loaded.current ? "stale" : "offline");
      setConnectionMessage(
        "Offline. Operational changes are disabled until connectivity returns.",
      );
    };
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    const db = createClient();
    const channel = db.channel(`operations-${pathname.replaceAll("/", "-")}`);
    // A single mutation can touch several rows on several tables at once —
    // creating a job writes `jobs`, five `job_events` rows, a `job_activities`
    // row, and a `notifications` row in one call. Postgres Changes fires once
    // per row, so without coalescing, one mutation fans out into a burst of
    // full-reload requests from every connected client at the same instant.
    // Batching same-tick events into one trailing refresh keeps that burst to
    // a single reload per client no matter how many rows a mutation touched.
    const pendingDomains = new Set<CoreDomain>();
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = (domain: CoreDomain) => {
      pendingDomains.add(domain);
      if (flushTimer) return;
      flushTimer = setTimeout(() => {
        flushTimer = null;
        const domains = new Set(pendingDomains);
        pendingDomains.clear();
        void refresh(domains);
      }, 400);
    };
    for (const [table, domain] of Object.entries(coreTableDomain)) {
      if (activeDomains.has(domain))
        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          () => scheduleRefresh(domain),
        );
    }
    channel.subscribe();
    const auth = db.auth.onAuthStateChange(() => void refresh());
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      if (flushTimer) clearTimeout(flushTimer);
      auth.data.subscription.unsubscribe();
      void db.removeChannel(channel);
    };
  }, [activeDomains, pathname, refresh]);
  const canMutate = canAttemptOperation(connectionState);
  const guard = React.useCallback(
    () =>
      canMutate
        ? null
        : ({
            ok: false,
            error: {
              code: "read_only",
              message:
                "Changes are disabled until the live connection is restored.",
            },
          } as MutationResult<never>),
    [canMutate],
  );
  const run = React.useCallback(
    async <T,>(
      work: () => PromiseLike<{ data: T | null; error: unknown }>,
    ): Promise<MutationResult<T>> => {
      const blocked = guard();
      if (blocked) return blocked;
      let result: { data: T | null; error: unknown };
      try {
        result = await work();
        if (result.error) throw result.error;
      } catch (error) {
        return failure(error);
      }
      // The write has already committed if this point is reached. A refresh
      // failure must not claim that the mutation failed and encourage a duplicate retry.
      try {
        await refresh();
      } catch (error) {
        log("error", "operations_post_mutation_refresh_failed", {
          ...operationErrorContext(error),
        });
      }
      return { ok: true, data: result.data as T };
    },
    [guard, refresh],
  );
  /**
   * Runs a delivery pass once a notifying mutation has actually succeeded.
   * Failures are the pass's own to log — a job was still created.
   */
  const notifying = React.useCallback(
    async <T,>(work: Promise<MutationResult<T>>): Promise<MutationResult<T>> => {
      const result = await work;
      if (result.ok) requestNotificationDelivery();
      return result;
    },
    [],
  );
  const value = React.useMemo<Value>(
    () => ({
      ...state,
      hydrated: connectionState !== "loading",
      connected: connectionState === "ready",
      connectionState,
      connectionMessage,
      canMutate,
      currentUser,
      refresh,
      // Every mutation below that the database answers with a notification row
      // asks for a delivery pass afterwards, so the alert reaches a phone and
      // not only the in-app bell. The pass itself decides what is actually
      // pending — see /api/notifications/deliver.
      createJob: (input) =>
        notifying(run(async () => {
          const r = await createClient().rpc("create_job", {
            customer_id: input.customerId,
            job_address: input.address,
            job_phone: input.phone,
            service: input.serviceType,
            container_size: input.dumpsterSize,
            driver_id: input.assignedDriverId,
            truck_id: input.assignedTruckId,
            dumpster_id: input.assignedDumpsterId,
            schedule_at: new Date(input.scheduledFor).toISOString(),
            job_notes: input.notes,
            traffic: input.trafficInstructions,
            customer_name: input.customerName || null,
            rep_id: input.salesRepId,
          });
          // The customer hears about the booking straight away (2026-10-01).
          if (r.data && !r.error) confirmJobInBackground(r.data.id);
          return { data: r.data ? mapJob(r.data) : null, error: r.error };
        })),
      createSwap: (sourceJobId, input) =>
        notifying(run(async () => {
          const r = await createClient().rpc("create_container_swap", {
            source_job_id: sourceJobId,
            replacement_id: input.assignedDumpsterId,
            schedule_at: new Date(input.scheduledFor).toISOString(),
            driver_id: input.assignedDriverId,
            truck_id: input.assignedTruckId,
            pickup_at: input.expectedPickupAt ? new Date(input.expectedPickupAt).toISOString() : null,
            job_notes: input.notes,
          });
          if (r.data && !r.error) confirmJobInBackground(r.data.id);
          return { data: r.data ? mapJob(r.data) : null, error: r.error };
        })),
      recordHistoricalSwap: (sourceJobId, replacementId, completedOn, reason) =>
        run(async () => {
          const r = await createClient().rpc("record_historical_swap", {
            source_job_id: sourceJobId, replacement_id: replacementId,
            completed_on: completedOn, correction_reason: reason,
          });
          return { data: r.data ? mapJob(r.data) : null, error: r.error };
        }),
      updateJob: async (id, input) => {
        const before = state.jobs.find((job) => job.id === id);
        const r = await notifying(run(() =>
          createClient().rpc("edit_job", {
            target_job_id: id,
            customer_id: input.customerId,
            job_address: input.address,
            job_phone: input.phone,
            service: input.serviceType,
            container_size: input.dumpsterSize,
            driver_id: input.assignedDriverId,
            truck_id: input.assignedTruckId,
            dumpster_id: input.assignedDumpsterId,
            schedule_at: new Date(input.scheduledFor).toISOString(),
            job_notes: input.notes,
            traffic: input.trafficInstructions,
            customer_name: input.customerName || null,
            rep_id: input.salesRepId,
          }),
        ));
        // A new time or place replaces the confirmation the customer holds.
        if (r.ok && before && changesCustomerDetails(before, input)) confirmJobInBackground(id);
        return r.ok ? { ok: true, data: undefined } : r;
      },
      updateJobStatus: async (id, status) => {
        const r = await notifying(run(() =>
          createClient().rpc("update_assigned_job_status", {
            target_job_id: id,
            next_status: status,
          }),
        ));
        return r.ok ? { ok: true, data: undefined } : r;
      },
      completeJobAsDispatcher: (id, reason) =>
        notifying(run(async () => {
          const r = await createClient().rpc("complete_job_as_dispatch", {
            target_job_id: id,
            override_reason: reason ?? null,
          });
          return { data: r.data ? mapJob(r.data) : null, error: r.error };
        })),
      advanceJobAsDispatcher: (id, status, reason) =>
        notifying(run(async () => {
          const r = await createClient().rpc("advance_job_as_dispatch", {
            target_job_id: id,
            next_status: status,
            advance_reason: reason?.trim() || undefined,
          });
          return { data: r.data ? mapJob(r.data) : null, error: r.error };
        })),
      correctCompletedJob: (id, dumpsterId, reason, pickupAt) =>
        notifying(run(async () => {
          const r = await createClient().rpc("correct_completed_job", {
            target_job_id: id,
            corrected_dumpster_id: dumpsterId,
            correction_reason: reason,
            corrected_pickup_at: pickupAt ?? null,
          });
          return { data: r.data ? mapJob(r.data) : null, error: r.error };
        })),
      cancelJob: (id, reason) =>
        notifying(run(async () => {
          const r = await createClient().rpc("cancel_job", {
            target_job_id: id,
            cancel_reason: reason,
          });
          return { data: r.data ? mapJob(r.data) : null, error: r.error };
        })),
      archiveCancelledJob: (id, reason) =>
        notifying(run(async () => {
          const r = await createClient().rpc("archive_cancelled_job", {
            target_job_id: id,
            archive_note: reason,
          });
          return { data: r.data ? mapJob(r.data) : null, error: r.error };
        })),
      setJobPickupPlan: (id, pickupAt) =>
        notifying(run(async () => {
          const r = await createClient().rpc("set_job_pickup_plan", {
            target_job_id: id,
            pickup_at: pickupAt,
          });
          return { data: r.data ? mapJob(r.data) : null, error: r.error };
        })),
      logDryRun: async (id, reason) => {
        const r = await notifying(run(() =>
          createClient().rpc("log_assigned_job_dry_run", {
            target_job_id: id,
            dry_run_reason: reason,
          }),
        ));
        return r.ok ? { ok: true, data: undefined } : r;
      },
      /**
       * File the scale ticket for a haul. Goes through the RPC rather than a
       * table write so a driver — who is not staff and cannot write the table
       * directly — can record their own job's ticket, and so a correction
       * updates the existing ticket instead of billing the trip twice.
       */
      recordDisposalTicket: (jobId, input) =>
        notifying(run(async () => {
          const r = await createClient().rpc("record_disposal_ticket", {
            target_job_id: jobId,
            net_lbs: input.netWeightLbs,
            ticket_no: input.ticketNumber ?? "",
            disposal_vendor_id: input.vendorId ?? null,
            gross_lbs: input.grossWeightLbs ?? null,
            tare_lbs: input.tareWeightLbs ?? null,
            weighed: input.weighedAt ?? null,
            ticket_notes: input.notes ?? "",
            fee_cents: input.disposalFeeCents ?? null,
            site_id: input.disposalSiteId ?? null,
          });
          return {
            data: r.data ? mapDisposalTicket(r.data as DisposalTicketRow) : null,
            error: r.error,
          };
        })),
      assignDriver: (jobId, driverId) =>
        notifying(run(async () => {
          const r = await createClient().rpc("assign_job", {
            target_job_id: jobId,
            driver_id: driverId,
          });
          return { data: r.data ? mapJob(r.data) : null, error: r.error };
        })),
      acknowledgeNotification: async (id) => {
        const r = await run(() =>
          createClient()
            .from("notifications")
            .update({ acknowledged_at: new Date().toISOString() })
            .eq("id", id)
            .select()
            .single(),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
      acknowledgeAll: async (recipient) => {
        const r = await run(() =>
          createClient()
            .from("notifications")
            .update({ acknowledged_at: new Date().toISOString() })
            .eq("recipient_user_id", recipient)
            .is("acknowledged_at", null)
            .select(),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
      notificationsFor: (recipient) =>
        state.notifications
          .filter((n) => n.recipientUserId === recipient)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      setUserAccessRole: async (id, role) => {
        const r = await run(async () => {
          const response = await fetch(`/api/admin/employees/${id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ accessRole: role }),
          });
          return {
            data: null,
            error: response.ok
              ? null
              : {
                  message: await apiErrorMessage(
                    response,
                    "Access role could not be updated.",
                  ),
                },
          };
        });
        return r.ok ? { ok: true, data: undefined } : r;
      },
      setPermissionOverride: async (id, key, enabled) => {
        const user = state.users.find((u) => u.id === id);
        const overrides = { ...user?.permissionOverrides, [key]: enabled };
        const r = await run(async () => {
          const response = await fetch(`/api/admin/employees/${id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ permissionOverrides: overrides }),
          });
          return {
            data: null,
            error: response.ok
              ? null
              : {
                  message: await apiErrorMessage(
                    response,
                    "Permission could not be updated.",
                  ),
                },
          };
        });
        return r.ok ? { ok: true, data: undefined } : r;
      },
      resetPermissionOverrides: async (id) => {
        const r = await run(async () => {
          const response = await fetch(`/api/admin/employees/${id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ permissionOverrides: {} }),
          });
          return {
            data: null,
            error: response.ok
              ? null
              : {
                  message: await apiErrorMessage(
                    response,
                    "Permission overrides could not be reset.",
                  ),
                },
          };
        });
        return r.ok ? { ok: true, data: undefined } : r;
      },
      updateEmployeeDetails: async (id, patch) => {
        const r = await run(async () => {
          const response = await fetch(`/api/admin/employees/${id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(patch),
          });
          return {
            data: null,
            error: response.ok
              ? null
              : {
                  message: await apiErrorMessage(
                    response,
                    "Employee details could not be updated.",
                  ),
                },
          };
        });
        return r.ok ? { ok: true, data: undefined } : r;
      },
      recordTimeEntry: (type) =>
        run(async () => {
          const r = await createClient().rpc("record_time_event", {
            next_type: type,
          });
          return { data: r.data ? mapTimeEntry(r.data) : null, error: r.error };
        }),
      createTimeRequest: async (input) => {
        if (!currentUser)
          return failure({
            code: "unauthorized",
            message: "Sign in before submitting a request.",
          });
        const r = await run(() =>
          createClient()
            .from("time_requests")
            .insert({
              user_id: currentUser.id,
              submitted_by_id: currentUser.id,
              kind: input.kind,
              status: "pending",
              requested_for: input.requestedFor,
              hours: input.hours,
              reason: input.reason.trim(),
              target_entry_id: input.targetEntryId ?? null,
              requested_entry_type: input.requestedEntryType ?? null,
              requested_at: input.requestedAt ?? null,
            })
            .select(),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
      reviewTimeRequest: async (id, decision) => {
        const r = await run(() =>
          createClient().rpc("review_time_request", {
            request_id: id,
            decision,
          }),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
      adjustPtoBalance: async (id, deltaHours, reason) => {
        const r = await run(() => createClient().rpc("adjust_pto_balance", {
          target_user_id: id,
          delta_hours: deltaHours,
          adjustment_reason: reason,
        }));
        return r.ok ? { ok: true, data: undefined } : r;
      },
      uploadJobPhotos: async (jobId, files) => {
        const blocked = guard();
        if (blocked) return blocked;
        try {
          for (const file of files) {
            if (file.size > 10 * 1024 * 1024)
              throw new Error(`${file.name} exceeds the 10 MB limit.`);
            if (
              ![
                "image/jpeg",
                "image/png",
                "image/webp",
                "image/heic",
                "image/heif",
              ].includes(
                file.type,
              )
            )
              throw new Error(`${file.name} is not a supported image type.`);
            const path = `${jobId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
            const upload = await createClient()
              .storage.from("job-photos")
              .upload(path, file, { contentType: file.type });
            if (upload.error) throw upload.error;
            const record = await createClient()
              .from("job_photos")
              .insert({
                job_id: jobId,
                storage_path: path,
                uploaded_by_id: currentUser?.id,
              })
              .select();
            if (record.error) {
              await createClient().storage.from("job-photos").remove([path]);
              throw record.error;
            }
          }
          await refresh();
          return { ok: true, data: undefined };
        } catch (error) {
          return failure(error);
        }
      },
      addJobNote: async (jobId, body) => {
        const r = await run(() =>
          createClient()
            .from("job_notes")
            .insert({
              job_id: jobId,
              author_id: currentUser?.id,
              body: body.trim(),
            })
            .select(),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
      saveCustomer: async (input, id) => {
        const payload = {
          name: input.name.trim(),
          phone: input.phone.trim(),
          email: input.email.trim(),
          address: input.address.trim(),
          billing_contact_name: input.billingContactName.trim(),
          billing_email: input.billingEmail.trim().toLowerCase(),
          billing_address_line1: input.billingAddressLine1.trim(),
          billing_address_line2: input.billingAddressLine2.trim(),
          billing_city: input.billingCity.trim(),
          billing_state: input.billingState.trim().toUpperCase(),
          billing_postal_code: input.billingPostalCode.trim(),
          billing_country: input.billingCountry,
          customer_group: input.group ?? null,
          is_active: true,
        };
        const r = await run(() =>
          id
            ? createClient()
                .from("customers")
                .update(payload)
                .eq("id", id)
                .select()
            : createClient().from("customers").insert(payload).select(),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
      deactivateCustomer: async (id) => {
        const r = await run(() =>
          createClient()
            .from("customers")
            .update({ is_active: false, deleted_at: new Date().toISOString() })
            .eq("id", id)
            .select(),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
      saveVendor: async (input, id) => {
        const payload = {
          name: input.name.trim(),
          category: input.category.trim(),
          phone: input.phone.trim(),
          email: input.email.trim(),
          notes: input.notes.trim(),
          is_active: true,
        };
        const r = await run(() =>
          id
            ? createClient().from("vendors").update(payload).eq("id", id).select()
            : createClient().from("vendors").insert(payload).select(),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
      deactivateVendor: async (id) => {
        const r = await run(() =>
          createClient()
            .from("vendors")
            .update({ is_active: false, deleted_at: new Date().toISOString() })
            .eq("id", id)
            .select(),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
      saveTruck: async (input, id) => {
        const payload = {
          number: input.number.trim(),
          type: input.type,
          status: input.status,
          license_plate: input.licensePlate.trim(),
          assigned_driver_id: input.assignedDriverId,
          notes: input.notes,
        };
        const r = await run(() =>
          id
            ? createClient()
                .from("trucks")
                .update(payload)
                .eq("id", id)
                .select()
            : createClient().from("trucks").insert(payload).select(),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
      saveDumpster: async (input, id) => {
        const payload = {
          code: input.code.trim(),
          size: input.size,
          status: input.status,
          type: input.type,
          air_tag_id: input.airTagId,
          current_location: input.currentLocation.trim(),
          notes: input.notes,
        };
        const r = await run(() =>
          id
            ? createClient()
                .from("dumpsters")
                .update(payload)
                .eq("id", id)
                .select()
            : createClient().from("dumpsters").insert(payload).select(),
        );
        return r.ok ? { ok: true, data: undefined } : r;
      },
    }),
    [
      canMutate,
      connectionMessage,
      connectionState,
      currentUser,
      guard,
      notifying,
      refresh,
      run,
      state,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useOperations() {
  const value = React.useContext(Context);
  if (!value)
    throw new Error("useOperations must be used inside OperationsProvider");
  return value;
}
