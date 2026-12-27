"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { Topbar } from "@/components/dispatcher/Topbar";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";
import { Card, CardHeader } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { JobStatusBadge } from "@/components/ui/StatusBadge";
import { useOperations } from "@/components/system/OperationsProvider";
import { useExpandedOperations } from "@/components/system/ExpandedOperationsProvider";
import { formatDateTime, formatTime } from "@/lib/utils";
import {
  DEFAULT_JOB_TIME,
  joinLocalDateTime,
  localDateTimeParts,
} from "@/lib/job-dates";
import { openPlacementForJob, pickupTiming } from "@/lib/pickups";
import type { AcknowledgementEntry, JobEvent } from "@/lib/types";
import { manualAdvanceTargets, type ManualAdvanceTarget } from "@/lib/job-transitions";
import { CreateJobModal } from "@/components/dispatcher/CreateJobModal";
import { JobConfirmationCard } from "@/components/dispatcher/JobConfirmation";
import { useToast } from "@/components/system/ToastProvider";
import { useConfirm } from "@/components/system/ConfirmProvider";
import { ReasonDialog } from "@/components/ui/ReasonDialog";
import { Modal } from "@/components/ui/Modal";
import { pacificDate } from "@/lib/time-clock";

const advanceLabels: Record<ManualAdvanceTarget, string> = { en_route: "En Route", arrived: "Arrived", complete: "Complete" };

// Screen 4 — Job Details (dispatcher view).
export default function JobDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = React.use(params);
  const {
    jobs,
    activities: allActivities,
    customers,
    dumpsters,
    jobNotes,
    trucks,
    users,
    hydrated,
    jobDetailLoad,
    connectionState,
    refresh,
    completeJobAsDispatcher,
    advanceJobAsDispatcher,
    correctCompletedJob,
    recordHistoricalSwap,
    cancelJob,
    archiveCancelledJob,
    uploadJobPhotos,
    canMutate,
    openPlacements,
  } = useOperations();
  const [swapOpen, setSwapOpen] = React.useState(false);
  const [pastOpen, setPastOpen] = React.useState(false);
  const [pastReplacement, setPastReplacement] = React.useState("");
  const [pastDate, setPastDate] = React.useState("");
  const [pastReason, setPastReason] = React.useState("");
  const [editOpen, setEditOpen] = React.useState(false);
  const [actionsOpen, setActionsOpen] = React.useState(false);
  const [reasonMode, setReasonMode] = React.useState<
    "cancel" | "complete" | "archive" | null
  >(null);
  const [busy, setBusy] = React.useState(false);
  const closePastSwap = React.useCallback(() => { if (!busy) setPastOpen(false); }, [busy]);
  const [correctionOpen, setCorrectionOpen] = React.useState(false);
  const [correctedDumpsterId, setCorrectedDumpsterId] = React.useState("");
  const [correctionReason, setCorrectionReason] = React.useState("");
  const [correctedPickupDate, setCorrectedPickupDate] = React.useState("");
  const [correctedPickupTime, setCorrectedPickupTime] =
    React.useState(DEFAULT_JOB_TIME);
  const [selectedPhotoUrl, setSelectedPhotoUrl] = React.useState<string | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const confirm = useConfirm();
  const job = jobs.find(
    (item) =>
      item.id === id || item.reference === id || item.reference === `#${id}`,
  );
  // Global hydration only means some operations data has loaded. An older
  // completed job is fetched by ID after navigating from the list, and may
  // not be in the scheduling window yet. Never turn that delay into a 404.
  const detailSettled = jobDetailLoad?.id === id;
  const connectionFailed = ["stale", "offline", "error", "unauthorized"].includes(connectionState);
  if (!hydrated || !detailSettled || jobDetailLoad?.status === "error" || !job) {
    const failed = connectionFailed || (detailSettled && (jobDetailLoad?.status === "error" || !job));
    return (
      <>
        <Topbar title="Job details" />
        <div className="portal-content">
          <Link href="/dispatcher/jobs" className="inline-flex mb-4 text-brand-blue font-medium">Back to Jobs</Link>
          <Card className="p-5">
            <p role="status">{failed ? "This job could not be loaded. Try again to retrieve the original record." : "Loading job details…"}</p>
            {failed && <Button className="mt-3" variant="secondary" onClick={() => void refresh()}>Retry</Button>}
          </Card>
        </div>
      </>
    );
  }

  const customer = customers.find((item) => item.id === job.customerId);
  const driver = job.assignedDriverId
    ? users.find((item) => item.id === job.assignedDriverId)
    : null;
  const truck = job.assignedTruckId
    ? trucks.find((item) => item.id === job.assignedTruckId)
    : null;
  const dumpster = job.assignedDumpsterId
    ? dumpsters.find((item) => item.id === job.assignedDumpsterId)
    : null;
  const rental = openPlacementForJob(job, openPlacements);
  const rootId = job.swapRootJobId ?? job.id;
  const root = jobs.find((item) => item.id === rootId);
  const swaps = jobs.filter((item) => item.swapRootJobId === rootId);
  const pendingSwap = rental && swaps.find((item) =>
    item.swapOutgoingPlacementId === rental.id &&
    (item.status === "pending" || item.status === "en_route" || item.status === "arrived"),
  );
  const outgoingPlacement = openPlacements.find((item) => item.id === job.swapOutgoingPlacementId);
  const outgoing = dumpsters.find((item) => item.id === outgoingPlacement?.dumpsterId);
  const notes = jobNotes.filter((item) => item.jobId === job.id);
  const activities = allActivities.filter(
    (activity) => activity.jobId === job.id,
  );
  const complete = async (reason?: string) => {
    if (busy) return;
    const ok = await confirm({
      title: `Complete ${job.reference}?`,
      message: "This records completion in the permanent audit history.",
      confirmLabel: "Complete Job",
    });
    if (!ok) return;
    setBusy(true);
    const result = await completeJobAsDispatcher(job.id, reason);
    setBusy(false);
    toast(result.ok ? "Job completed" : result.error.message, {
      tone: result.ok ? "success" : "error",
    });
    if (result.ok) setReasonMode(null);
  };
  // One tap: the office marks the step and it is recorded as theirs.
  const advance = async (target: ManualAdvanceTarget) => {
    if (busy) return;
    setBusy(true);
    const result = await advanceJobAsDispatcher(job.id, target);
    setBusy(false);
    toast(result.ok ? `Job marked ${advanceLabels[target].toLowerCase()}` : result.error.message, {
      tone: result.ok ? "success" : "error",
    });
  };
  const cancel = async (reason: string) => {
    if (busy) return;
    setBusy(true);
    const result = await cancelJob(job.id, reason);
    setBusy(false);
    toast(result.ok ? "Job cancelled" : result.error.message, {
      tone: result.ok ? "success" : "error",
    });
    if (result.ok) setReasonMode(null);
  };
  const savePastSwap = async () => {
    if (!pastReplacement || !pastDate || pastReason.trim().length < 3 || busy) return;
    setBusy(true);
    const result = await recordHistoricalSwap(job.id, pastReplacement, pastDate, pastReason);
    setBusy(false);
    toast(result.ok ? `${result.data.reference} recorded as completed` : result.error.message, { tone: result.ok ? "success" : "error" });
    if (result.ok) { setPastOpen(false); setPastReplacement(""); setPastDate(""); setPastReason(""); }
  };
  const correctAssignment = async () => {
    if (!correctedDumpsterId || correctionReason.trim().length < 3 || busy) return;
    setBusy(true);
    const pickupAt = joinLocalDateTime(correctedPickupDate, correctedPickupTime);
    const result = await correctCompletedJob(
      job.id,
      correctedDumpsterId,
      correctionReason,
      pickupAt ? new Date(pickupAt).toISOString() : null,
    );
    setBusy(false);
    toast(result.ok ? "Completed job corrected" : result.error.message, {
      tone: result.ok ? "success" : "error",
    });
    if (result.ok) {
      setCorrectionOpen(false);
      setCorrectionReason("");
    }
  };
  const archive = async (reason: string) => {
    if (busy) return;
    setBusy(true);
    const result = await archiveCancelledJob(job.id, reason);
    setBusy(false);
    toast(result.ok ? "Cancelled job archived" : result.error.message, {
      tone: result.ok ? "success" : "error",
    });
    if (result.ok) setReasonMode(null);
  };
  const addPhotos = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    setBusy(true);
    const result = await uploadJobPhotos(job.id, files);
    setBusy(false);
    toast(
      result.ok
        ? `${files.length} photo${files.length === 1 ? "" : "s"} uploaded`
        : result.error.message,
      { tone: result.ok ? "success" : "error" },
    );
    event.target.value = "";
  };

  return (
    <>
      <Topbar
        title={`Job ${job.reference}`}
        action={
          <div className="flex items-center gap-2">
            {/* Desktop: full action row */}
            <div className="hidden items-center gap-2 lg:flex">
              <Button
                disabled={!canMutate || busy || Boolean(job.historicalSwapSourceJobId)}
                variant="secondary"
                aria-label="Edit job"
                onClick={() => setEditOpen(true)}
              >
                <Icon name="edit" width={16} height={16} />
                Edit Job
              </Button>
              {job.status !== "complete" && job.status !== "cancelled" && (
                <Button
                  disabled={!canMutate || busy}
                  variant="danger"
                  onClick={() => setReasonMode("cancel")}
                >
                  Cancel
                </Button>
              )}
              {job.status === "complete" && !job.historicalSwapSourceJobId && (
                <Button
                  disabled={!canMutate || busy}
                  variant="secondary"
                  onClick={() => {
                    setCorrectedDumpsterId(job.assignedDumpsterId ?? "");
                    // The correction saves the pickup date as shown, so it
                    // starts from the one on file rather than blanking it.
                    const pickup = job.expectedPickupAt
                      ? localDateTimeParts(job.expectedPickupAt)
                      : { date: "", time: DEFAULT_JOB_TIME };
                    setCorrectedPickupDate(pickup.date);
                    setCorrectedPickupTime(pickup.time);
                    setCorrectionOpen((open) => !open);
                  }}
                >
                  Correct Assignment
                </Button>
              )}
              {job.status === "cancelled" && !job.archivedAt && (
                <Button
                  disabled={!canMutate || busy}
                  variant="secondary"
                  onClick={() => setReasonMode("archive")}
                >
                  Archive
                </Button>
              )}
            </div>

            {/* Mobile: Edit/Cancel collapse into a menu so the header doesn't
                crowd search + notifications + a primary action into one row */}
            <div className="relative lg:hidden">
              <button
                type="button"
                onClick={() => setActionsOpen((open) => !open)}
                aria-label="More actions"
                aria-expanded={actionsOpen}
                className="rounded p-2 text-brand-steel hover:bg-brand-mist"
              >
                <Icon name="more" />
              </button>
              {actionsOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close menu"
                    onClick={() => setActionsOpen(false)}
                    className="fixed inset-0 z-40 cursor-default"
                  />
                  <div className="absolute right-0 top-full z-50 mt-2 w-44 overflow-hidden rounded border border-brand-ice bg-white shadow-card">
                    <button
                      type="button"
                      disabled={!canMutate || busy || Boolean(job.historicalSwapSourceJobId)}
                      onClick={() => {
                        setActionsOpen(false);
                        setEditOpen(true);
                      }}
                      className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm text-brand-charcoal hover:bg-brand-mist disabled:opacity-50"
                    >
                      <Icon name="edit" width={16} height={16} />
                      Edit Job
                    </button>
                    {job.status !== "complete" && job.status !== "cancelled" && (
                      <button
                        type="button"
                        disabled={!canMutate || busy}
                        onClick={() => {
                          setActionsOpen(false);
                          setReasonMode("cancel");
                        }}
                        className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Icon name="close" width={16} height={16} />
                        Cancel Job
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            {job.status === "arrived" && (
              <Button
                disabled={!canMutate || busy}
                onClick={() =>
                  job.photos.length
                    ? void complete()
                    : setReasonMode("complete")
                }
                aria-label="Mark job complete"
              >
                <Icon name="check" width={16} height={16} />
                <span className="hidden lg:inline">Mark Complete</span>
              </Button>
            )}
          </div>
        }
      />

      <div className="portal-content space-y-5">
        <Link
          href="/dispatcher/jobs"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm text-brand-steel hover:text-brand-charcoal"
        >
          <Icon
            name="chevron-right"
            width={16}
            height={16}
            className="rotate-180"
          />
          Back to Jobs
        </Link>

        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-heading text-2xl font-bold uppercase tracking-wide text-brand-charcoal">
            Job {job.reference}
          </h2>
          <JobStatusBadge status={job.status} dropOff={Boolean(rental)} />
          {job.historicalSwapSourceJobId && <span className="text-xs text-brand-steel">Historical record</span>}
          {job.status === "complete" && ["Delivery", "Swap / Exchange"].includes(job.serviceType) && (
            <Button variant="secondary" disabled={!canMutate || busy} onClick={() => setPastOpen(true)}>
              Record Past Swap
            </Button>
          )}
          {rental && !pendingSwap && (
            <Button disabled={!canMutate || busy} onClick={() => setSwapOpen(true)}>
              Swap
            </Button>
          )}
        </div>
        {swaps.length > 0 && (
          <Card>
            <CardHeader title="Swap History" />
            <ul className="space-y-2 p-4 text-sm">
              {root && root.id !== job.id && (
                <li>
                  Original job{" "}
                  <Link href={`/dispatcher/jobs/${root.id}`} className="font-medium text-brand-blue hover:underline">
                    {root.reference}
                  </Link>
                </li>
              )}
              {swaps.map((swap) => (
                <li key={swap.id} className="flex flex-wrap items-center gap-2">
                  <Link href={`/dispatcher/jobs/${swap.id}`} className="font-medium text-brand-blue hover:underline">
                    {swap.reference}
                  </Link>
                  {swap.status === "pending" ? "Swap Requested" : <JobStatusBadge status={swap.status} />}
                  {swap.historicalSwapSourceJobId && <span className="text-xs text-brand-steel">Historical correction</span>}
                  <span className="text-brand-steel">{swap.historicalSwapSourceJobId ? pacificDate(swap.scheduledFor) : formatDateTime(swap.scheduledFor)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {manualAdvanceTargets(job.status).length > 0 && (
          <Card>
            <CardHeader title="Update status from the office" />
            <div className="flex flex-wrap items-center gap-2 p-4">
              <p className="mr-2 text-sm text-brand-steel">
                Use this when the driver did not tap the status, or no driver went.
              </p>
              {manualAdvanceTargets(job.status).map((target) => (
                <Button
                  key={target}
                  variant="secondary"
                  disabled={!canMutate || busy}
                  onClick={() => void advance(target)}
                >
                  Mark {advanceLabels[target]}
                </Button>
              ))}
            </div>
          </Card>
        )}
        {correctionOpen && job.status === "complete" && (
          <Card className="border-brand-blue/40">
            <CardHeader title="Correct completed assignment" />
            <div className="grid gap-3 p-4 sm:grid-cols-3">
              <label className="text-sm font-medium">Dumpster
                <Select value={correctedDumpsterId} onChange={(event) => setCorrectedDumpsterId(event.target.value)}>
                  <option value="">Select dumpster</option>
                  {dumpsters.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.size}</option>)}
                </Select>
              </label>
              <div className="grid grid-cols-[3fr_2fr] gap-2">
                <label className="text-sm font-medium">Expected pickup
                  <Input type="date" value={correctedPickupDate} onChange={(event) => setCorrectedPickupDate(event.target.value)} />
                </label>
                <label className="text-sm font-medium">Time
                  <Input type="time" value={correctedPickupTime} onChange={(event) => setCorrectedPickupTime(event.target.value)} />
                </label>
              </div>
              <label className="text-sm font-medium">Reason
                <Input value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} placeholder="Wrong dumpster selected" />
              </label>
              <div className="sm:col-span-3 flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setCorrectionOpen(false)}>Cancel</Button>
                <Button disabled={!correctedDumpsterId || correctionReason.trim().length < 3 || busy} onClick={() => void correctAssignment()}>Save correction</Button>
              </div>
            </div>
          </Card>
        )}

        <div className="grid gap-5 lg:grid-cols-3">
          {/* Job Information */}
          <Card className="lg:col-span-1">
            <CardHeader title="Job Information" />
            <dl className="px-5 py-4 space-y-3.5 text-sm">
              <Row label="Customer" value={customer?.name} />
              <Row label="Address" value={job.address} />
              <Row label="Phone" value={job.phone} />
              <Row label="Service Type" value={job.serviceType} />
              <Row label="Dumpster Size" value={job.dumpsterSize} />
              <Row
                label="Scheduled Date"
                value={job.historicalSwapSourceJobId ? pacificDate(job.scheduledFor) : formatDateTime(job.scheduledFor)}
              />
              <Row
                label="Sales Rep"
                value={
                  users.find((item) => item.id === job.salesRepId)?.fullName ??
                  "—"
                }
              />
              <Row
                label="Traffic Instructions"
                value={job.trafficInstructions || "—"}
              />
              <Row label="Notes" value={job.notes || "—"} />
              {rental && (
                <Row
                  label="Pickup"
                  value={
                    rental.expectedPickupAt
                      ? `${formatDateTime(rental.expectedPickupAt)}${
                          pickupTiming(rental) === "overdue"
                            ? " · overdue"
                            : pickupTiming(rental) === "today"
                              ? " · needed today"
                              : ""
                        }`
                      : "Needed · not scheduled"
                  }
                />
              )}
            </dl>
          </Card>

          {/* Assignments */}
          <Card className="lg:col-span-1">
            <CardHeader title="Assignments" />
            <div className="px-5 py-4 space-y-4">
              <Assignment
                icon="employees"
                label="Driver"
                value={driver?.fullName ?? "Unassigned"}
                initials={driver?.initials}
                photoUrl={driver?.avatarUrl}
              />
              <Assignment
                icon="truck"
                label="Truck"
                value={truck?.number ?? "Unassigned"}
              />
              <Assignment
                icon="dumpster"
                label={job.swapRootJobId ? "Replacement Container" : "Dumpster"}
                value={dumpster?.code ?? "Unassigned"}
              />
              {outgoing && (
                <Assignment icon="dumpster" label="Container to Pick Up" value={outgoing.code} />
              )}
              {job.assignedDriverId && (
                <AssignmentAcknowledgement jobId={job.id} />
              )}
            </div>
          </Card>

          {/* Job Status timeline */}
          <Card className="lg:col-span-1">
            <CardHeader title="Job Status" />
            <ol className="px-5 py-4 space-y-4">
              {job.timeline.map((event, i) => (
                <TimelineStep
                  key={event.type}
                  event={event}
                  last={i === job.timeline.length - 1}
                />
              ))}
            </ol>
          </Card>
        </div>

        <JobConfirmationCard
          jobId={job.id}
          scheduledFor={job.scheduledFor}
          customerEmail={customer?.email || customer?.billingEmail || ""}
          closed={job.status === "complete" || job.status === "cancelled"}
        />

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Photos */}
          <Card>
            <CardHeader title="Photos" />
            <div className="px-5 py-4 flex flex-wrap gap-3">
              {job.photos.map((p) => (
                <div key={p.id} className="relative h-20 w-20 overflow-hidden rounded border border-brand-ice bg-brand-mist">
                  <div
                    className="h-full w-full flex items-center justify-center text-brand-silver"
                    style={p.url ? { backgroundImage: `url(${p.url})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}
                    role={p.url ? "img" : undefined}
                    aria-label={p.url ? "Job photo" : undefined}
                  >
                    {!p.url && <Icon name="photo" width={26} height={26} />}
                  </div>
                  {p.url && (
                    <button
                      type="button"
                      onClick={() => setSelectedPhotoUrl(p.url)}
                      className="absolute inset-x-0 top-0 bottom-7 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-inset"
                      aria-label="View job photo full size"
                    />
                  )}
                  {p.url && (
                    <a
                      href={p.url}
                      download={`job-${job.reference}-photo`}
                      className="absolute inset-x-0 bottom-0 flex min-h-7 items-center justify-center bg-black/65 px-1 text-[10px] font-semibold text-white hover:bg-black/80"
                      aria-label="Download job photo"
                    >
                      Download
                    </a>
                  )}
                </div>
              ))}
              <button
                disabled={!canMutate || busy}
                onClick={() => fileInput.current?.click()}
                className="h-20 w-20 rounded border-2 border-dashed border-brand-ice flex flex-col items-center justify-center text-brand-steel hover:border-brand-blue hover:text-brand-blue transition-colors disabled:opacity-50"
              >
                <Icon name="plus" width={20} height={20} />
                <span className="text-[11px] mt-1">Add Photo</span>
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                onChange={addPhotos}
                className="sr-only"
                aria-label="Add job photos"
              />
            </div>
          </Card>

          <Card>
            <CardHeader title="Activity" />
            <ul className="px-5 py-4 space-y-4">
              {activities.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <span className="mt-1.5 h-2.5 w-2.5 rounded-full bg-brand-blue shrink-0" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-brand-charcoal">
                        {a.actorName}
                      </span>
                      <span className="text-xs text-brand-silver">
                        {formatTime(a.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-brand-steel">{a.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Job Notes" />
            <ul className="px-5 py-4 space-y-4">
              {notes.map((n) => (
                <li key={n.id} className="flex gap-3">
                  <Avatar initials={n.authorName.slice(0, 2)} size="sm" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-brand-charcoal">
                        {n.authorName}
                      </span>
                      <span className="text-xs text-brand-silver">
                        {formatTime(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-brand-steel">{n.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      <Modal open={selectedPhotoUrl !== null} onClose={() => setSelectedPhotoUrl(null)} title="Job photo" widthClass="max-w-5xl">
        {selectedPhotoUrl && (
          <div className="relative h-[70dvh] min-h-80 w-full bg-black">
            <Image src={selectedPhotoUrl} alt="Job evidence photo" fill unoptimized sizes="(max-width: 1024px) 100vw, 80vw" className="object-contain" />
          </div>
        )}
      </Modal>
      <Modal open={pastOpen} onClose={closePastSwap} title="Record Past Swap">
        <div className="space-y-4 p-5">
          <p className="text-sm text-brand-steel">Record a swap that already happened for {job.reference}. This adds a completed historical job only; it does not dispatch work, notify customers or drivers, or change current inventory and rentals.</p>
          <label className="block text-sm font-medium">Replacement container
            <Select value={pastReplacement} onChange={(e) => setPastReplacement(e.target.value)}>
              <option value="">Choose container</option>
              {dumpsters.filter((d) => d.id !== job.assignedDumpsterId).map((d) => <option key={d.id} value={d.id}>{d.code} · {d.size}</option>)}
            </Select>
          </label>
          <label className="block text-sm font-medium">Actual swap date
            <Input type="date" value={pastDate} min={pacificDate(new Date(Math.min(Date.parse(job.scheduledFor), Date.parse(job.timeline.find((event) => event.type === "completed")?.at ?? job.scheduledFor))))} max={pacificDate(new Date())} onChange={(e) => setPastDate(e.target.value)} />
          </label>
          <label className="block text-sm font-medium">Correction reason
            <Input value={pastReason} onChange={(e) => setPastReason(e.target.value)} placeholder="Why this past swap is being added" />
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => setPastOpen(false)}>Cancel</Button>
            <Button disabled={busy || !pastReplacement || !pastDate || pastReason.trim().length < 3} onClick={() => void savePastSwap()}>Record Completed Swap</Button>
          </div>
        </div>
      </Modal>
      <CreateJobModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        job={job}
      />
      {swapOpen && rental && (
        <CreateJobModal open={swapOpen} onClose={() => setSwapOpen(false)} swapFrom={{ job, placement: rental }} />
      )}
      <ReasonDialog
        open={reasonMode === "cancel"}
        onClose={() => setReasonMode(null)}
        onSubmit={cancel}
        busy={busy}
        title={`Cancel ${job.reference}`}
        label="Cancellation reason"
        confirmLabel="Cancel Job"
      />
      <ReasonDialog
        open={reasonMode === "archive"}
        onClose={() => setReasonMode(null)}
        onSubmit={archive}
        busy={busy}
        title={`Archive ${job.reference}`}
        label="Archive reason"
        confirmLabel="Archive Job"
      />
      <ReasonDialog
        open={reasonMode === "complete"}
        onClose={() => setReasonMode(null)}
        onSubmit={(reason) => complete(reason)}
        busy={busy}
        title={`Complete ${job.reference} without a photo`}
        label="Dispatcher override reason"
        confirmLabel="Complete Job"
      />
    </>
  );
}

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <dt className="font-heading text-xs uppercase tracking-wide text-brand-steel">
        {label}
      </dt>
      <dd className="text-brand-charcoal mt-0.5">{value}</dd>
    </div>
  );
}

function Assignment({
  icon,
  label,
  value,
  initials,
  photoUrl,
}: {
  icon: "employees" | "truck" | "dumpster" | "clipboard";
  label: string;
  value: string;
  initials?: string;
  photoUrl?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-9 w-9 rounded bg-brand-blue/10 text-brand-blue flex items-center justify-center">
        <Icon name={icon} width={18} height={18} />
      </div>
      <div>
        <div className="text-xs text-brand-steel">{label}</div>
        <div className="text-sm font-medium text-brand-charcoal flex items-center gap-1.5">
          {initials && (
            <Avatar initials={initials} src={photoUrl} alt={value} size="sm" />
          )}
          {value}
        </div>
      </div>
    </div>
  );
}

/**
 * Whether the assigned driver has acknowledged the job. The assignment
 * notification has always asked drivers to acknowledge; this surfaces the
 * answer to dispatch, who previously had no way to see it.
 */
function AssignmentAcknowledgement({ jobId }: { jobId: string }) {
  const { loadJobAcknowledgements } = useExpandedOperations();
  const [entries, setEntries] = React.useState<AcknowledgementEntry[] | null>(
    null,
  );

  React.useEffect(() => {
    let active = true;
    void loadJobAcknowledgements(jobId).then((result) => {
      if (active) setEntries(result.ok ? result.data : []);
    });
    return () => {
      active = false;
    };
  }, [jobId, loadJobAcknowledgements]);

  const acknowledged = entries?.find((entry) => entry.acknowledgedAt);
  const value = !entries
    ? "Checking…"
    : acknowledged
      ? `Acknowledged ${formatDateTime(acknowledged.acknowledgedAt!)}`
      : entries.length
        ? "Awaiting driver acknowledgement"
        : "No assignment alert sent";

  return <Assignment icon="clipboard" label="Acknowledgement" value={value} />;
}

const eventLabel: Record<JobEvent["type"], string> = {
  created: "Created",
  assigned: "Assigned",
  en_route: "En Route",
  arrived: "Arrived",
  dry_run: "Dry Run",
  completed: "Completed",
};

function TimelineStep({ event, last }: { event: JobEvent; last: boolean }) {
  const done = event.at !== null;
  return (
    <li className="flex gap-3">
      <div className="flex flex-col items-center">
        <span
          className={
            done
              ? "h-3 w-3 rounded-full bg-status-complete"
              : "h-3 w-3 rounded-full border-2 border-brand-ice bg-white"
          }
        />
        {!last && <span className="w-px flex-1 bg-brand-ice my-1" />}
      </div>
      <div className="pb-1">
        <div className="text-sm font-medium text-brand-charcoal">
          {eventLabel[event.type]}
        </div>
        <div className="text-xs text-brand-silver">
          {event.at ? formatDateTime(event.at) : "—"}
        </div>
      </div>
    </li>
  );
}
