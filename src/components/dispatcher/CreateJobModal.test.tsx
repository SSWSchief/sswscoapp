import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateJobModal } from "./CreateJobModal";
import JobDetailsPage from "@/app/dispatcher/jobs/[id]/page";
import JobsPage from "@/app/dispatcher/jobs/page";
import type {
  ContainerPlacement,
  Customer,
  Dumpster,
  Job,
  Truck,
  User,
} from "@/lib/types";

const state = {
  created: [] as Record<string, unknown>[],
  swaps: [] as { source: string; input: Record<string, unknown> }[],
  pastSwaps: [] as string[][],
  historyCalls: [] as (string | undefined)[][],
  historyJobs: [] as Job[],
  customers: [] as Customer[],
  pageJobs: null as Job[] | null,
  detailLoad: null as { id: string; status: "ready" | "missing" | "error" } | null,
  pagePlacements: null as ContainerPlacement[] | null,
};

const customers = [
  { id: "cust-1", name: "Vegas GC", phone: "702-555-0100", address: "1 A St" },
] as Customer[];
const users = [
  { id: "rep-1", fullName: "Annie Montoya", status: "active", accessRole: "dispatcher" },
  { id: "drv-1", fullName: "Matthew Hicks", status: "active", accessRole: "driver" },
] as User[];
const trucks = [
  {
    id: "truck-1",
    number: "T-01",
    type: "Roll-off Truck",
    status: "in_use",
    licensePlate: "NV-123",
    assignedDriverId: null,
    currentJobId: null,
    notes: "",
  },
] as Truck[];
const dumpster = (id: string, code: string, currentJobId: string | null = null) =>
  ({ id, code, size: "20 Yard", status: "in_yard", type: "Roll-off", currentJobId, currentLocation: "Yard", airTagId: null, notes: "" }) as unknown as Dumpster;
// 20001 is out at Vegas GC on a completed delivery; 20002 and 40001 are home,
// and 40001 is still loaded on a job that is under way.
const dumpsters = [
  dumpster("can-1", "20001", "job-delivered"),
  dumpster("can-2", "20002"),
  dumpster("can-3", "40001", "job-rolling"),
];
const openPlacements = [
  {
    id: "placement-1",
    customerId: "cust-1",
    dumpsterId: "can-1",
    address: "1 A St",
    deliveredJobId: "job-delivered",
    retrievedJobId: null,
    deliveredAt: "2026-09-17T17:37:00Z",
    retrievedAt: null,
    notes: "",
  },
] as ContainerPlacement[];
const jobs = [
  { id: "job-delivered", status: "complete" },
  { id: "job-rolling", status: "en_route" },
] as Job[];

vi.mock("@/components/system/OperationsProvider", () => ({
  useOperations: () => ({
    customers: state.customers,
    users,
    dumpsters,
    openPlacements: state.pagePlacements ?? openPlacements,
    jobs: state.pageJobs ?? jobs,
    hydrated: true,
    jobDetailLoad: state.detailLoad,
    connectionState: "ready",
    refresh: async () => {},
    activities: [],
    jobNotes: [],
    totals: { jobs: 16 },
    trucks,
    canMutate: true,
    createJob: async (input: Record<string, unknown>) => {
      state.created.push(input);
      return { ok: true, data: {} };
    },
    createSwap: async (source: string, input: Record<string, unknown>) => {
      state.swaps.push({ source, input });
      return { ok: true, data: { reference: "#1073-1" } };
    },
    recordHistoricalSwap: async (...args: string[]) => {
      state.pastSwaps.push(args);
      return { ok: true, data: { reference: "#1073-1" } };
    },
    updateJob: async () => ({ ok: true, data: undefined }),
    saveTruck: async () => ({ ok: true, data: undefined }),
  }),
}));
vi.mock("@/components/system/ToastProvider", () => ({
  useToast: () => ({ toast: () => {} }),
}));

vi.mock("@/components/system/ConfirmProvider", () => ({
  useConfirm: () => async () => true,
}));
vi.mock("@/components/dispatcher/Topbar", () => ({
  Topbar: () => null,
}));
vi.mock("@/components/dispatcher/JobConfirmation", () => ({
  JobConfirmationCard: () => null,
  JobConfirmationBadge: () => null,
  useJobConfirmationStates: () => new Map(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("status=complete"),
  notFound: () => { throw new Error("Not found"); },
}));
vi.mock("@/lib/completed-job-history", () => ({
  completionDate: (job: Job) => job.timeline.find((e) => e.type === "completed")?.at ?? job.scheduledFor,
  loadCompletedJobHistory: async (from?: string, to?: string) => {
    state.historyCalls.push([from, to]);
    return state.historyJobs.filter((job) => !from || !to || (job.scheduledFor.slice(0,10) >= from && job.scheduledFor.slice(0,10) <= to));
  },
}));

const fillRequired = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByPlaceholderText(/Enter address/i), "500 Sahara Ave");
  await user.selectOptions(screen.getByLabelText(/Service Type/i), "Delivery");
  await user.selectOptions(screen.getByLabelText(/Dumpster Size/i), "20 Yard");
  await user.type(screen.getByLabelText(/Scheduled Date/i), "2026-09-10");
};

describe("CreateJobModal — booking a customer who is not on the list", () => {
  afterEach(cleanup);
  beforeEach(() => {
    state.created = [];
    state.customers = customers;
  });

  it("sends a typed name for the server to resolve or create", async () => {
    render(<CreateJobModal open onClose={() => {}} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Customer/i), "Brand New Builders");
    await fillRequired(user);
    await user.click(screen.getByRole("button", { name: /Save Job/i }));

    await waitFor(() => expect(state.created).toHaveLength(1));
    expect(state.created[0]).toMatchObject({
      customerId: "",
      customerName: "Brand New Builders",
    });
  });

  it("reuses an existing customer even when the name is typed in a different case", async () => {
    render(<CreateJobModal open onClose={() => {}} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Customer/i), "vegas gc");
    await fillRequired(user);
    await user.click(screen.getByRole("button", { name: /Save Job/i }));

    await waitFor(() => expect(state.created).toHaveLength(1));
    // Matched, so no second "Vegas GC" is created and the phone comes along.
    expect(state.created[0]).toMatchObject({
      customerId: "cust-1",
      customerName: "",
      phone: "702-555-0100",
    });
  });

  it("records the representative who brought in the job", async () => {
    render(<CreateJobModal open onClose={() => {}} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Customer/i), "Vegas GC");
    await user.selectOptions(screen.getByLabelText(/Sales Rep/i), "rep-1");
    await fillRequired(user);
    await user.click(screen.getByRole("button", { name: /Save Job/i }));

    await waitFor(() => expect(state.created).toHaveLength(1));
    expect(state.created[0]).toMatchObject({ salesRepId: "rep-1" });
  });

  it("shows no asterisk on Customer but still requires one", async () => {
    render(<CreateJobModal open onClose={() => {}} />);
    const field = screen.getByLabelText(/^Customer/i);
    // Dispatch read the asterisk as "pick from this list only". It is gone,
    // while the control stays required for assistive technology.
    expect(field).toHaveAttribute("aria-required", "true");
    const label = screen.getByText("Customer", { selector: "label" });
    expect(label.textContent).not.toContain("*");
  });

  it("still refuses a job with no customer at all", async () => {
    render(<CreateJobModal open onClose={() => {}} />);
    const user = userEvent.setup();
    await fillRequired(user);
    await user.click(screen.getByRole("button", { name: /Save Job/i }));

    expect(
      await screen.findByText(/Pick a customer or type a new name/i),
    ).toBeInTheDocument();
    expect(state.created).toHaveLength(0);
  });

  it("edits the selected truck without discarding the work order", async () => {
    const view = render(<CreateJobModal open onClose={() => {}} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Customer/i), "Vegas GC");
    await user.type(screen.getByPlaceholderText(/Enter address/i), "500 Sahara Ave");
    await user.selectOptions(screen.getByLabelText(/Assign Truck/i), "truck-1");

    await user.click(screen.getByRole("button", { name: "Edit T-01" }));
    expect(screen.getByRole("dialog", { name: "Edit Truck" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Truck Number/i)).toHaveValue("T-01");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.getByRole("dialog", { name: "Create New Job" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Customer/i)).toHaveValue("Vegas GC");
    expect(screen.getByPlaceholderText(/Enter address/i)).toHaveValue(
      "500 Sahara Ave",
    );
    expect(screen.getByLabelText(/Assign Truck/i)).toHaveValue("truck-1");

    // A successful truck save refreshes every work-order domain. New array
    // identities must not be mistaken for a request to initialize the form.
    state.customers = [...customers];
    view.rerender(<CreateJobModal open onClose={() => {}} />);
    expect(screen.getByLabelText(/^Customer/i)).toHaveValue("Vegas GC");
    expect(screen.getByPlaceholderText(/Enter address/i)).toHaveValue(
      "500 Sahara Ave",
    );
  });
});

describe("CreateJobModal — schedule time", () => {
  afterEach(cleanup);
  beforeEach(() => {
    state.created = [];
    state.customers = customers;
  });

  it("books a date alone at the default time", async () => {
    render(<CreateJobModal open onClose={() => {}} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Customer/i), "Vegas GC");
    await fillRequired(user);
    await user.click(screen.getByRole("button", { name: /Save Job/i }));

    await waitFor(() => expect(state.created).toHaveLength(1));
    expect(state.created[0]).toMatchObject({ scheduledFor: "2026-09-10T08:00" });
  });

  it("takes a time set before or after the date", async () => {
    render(<CreateJobModal open onClose={() => {}} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Customer/i), "Vegas GC");
    const time = screen.getByLabelText(/^Time/);
    await user.clear(time);
    await user.type(time, "13:30");
    await fillRequired(user);
    await user.click(screen.getByRole("button", { name: /Save Job/i }));

    await waitFor(() => expect(state.created).toHaveLength(1));
    expect(state.created[0]).toMatchObject({ scheduledFor: "2026-09-10T13:30" });
  });
});

describe("CreateJobModal — which dumpster", () => {
  afterEach(cleanup);
  beforeEach(() => {
    state.created = [];
    state.customers = customers;
  });

  const optionLabels = () =>
    Array.from(
      (screen.getByLabelText(/Assign Dumpster/i) as HTMLSelectElement).options,
    ).map((option) => ({ label: option.textContent, disabled: option.disabled }));

  it("offers a pick-up only the can on site for that customer, pre-filled", async () => {
    render(<CreateJobModal open onClose={() => {}} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Customer/i), "Vegas GC");
    await user.selectOptions(screen.getByLabelText(/Service Type/i), "Pick-Up");

    expect(optionLabels().map((option) => option.label)).toEqual([
      "No dumpster",
      "20001 · 20 Yard at 1 A St",
    ]);
    expect(screen.getByLabelText(/Assign Dumpster/i)).toHaveValue("can-1");
    // The site address comes along when none was typed.
    expect(screen.getByPlaceholderText(/Enter address/i)).toHaveValue("1 A St");
  });

  it("keeps a can that is out on a rental off a delivery", async () => {
    render(<CreateJobModal open onClose={() => {}} />);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText(/Service Type/i), "Delivery");

    expect(optionLabels()).toEqual([
      { label: "No dumpster", disabled: false },
      { label: "20001 · 20 Yard (On site)", disabled: true },
      { label: "20002 · 20 Yard", disabled: false },
      { label: "40001 · 20 Yard (Active job)", disabled: true },
    ]);
  });
});

describe("CreateJobModal — linked swap", () => {
  afterEach(cleanup);

  it("keeps the customer and site, then sends the chosen replacement and assignment", async () => {
    state.swaps = [];
    state.customers = customers;
    const close = vi.fn();
    render(
      <CreateJobModal
        open
        onClose={close}
        swapFrom={{ job: { ...jobs[0], reference: "#1073" }, placement: openPlacements[0] }}
      />,
    );
    const user = userEvent.setup();
    expect(screen.getByLabelText(/^Customer/i)).toHaveValue("Vegas GC");
    expect(screen.getByPlaceholderText("Enter address")).toHaveValue("1 A St");
    expect(screen.getByLabelText(/Service Type/i)).toHaveValue("Swap / Exchange");
    const replacement = screen.getByLabelText(/Replacement Container/i);
    expect(screen.queryByRole("option", { name: /20001/ })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: /40001/ })).toBeDisabled();
    await user.selectOptions(replacement, "can-2");
    await user.selectOptions(screen.getByLabelText(/Assign Driver/i), "drv-1");
    await user.type(screen.getByLabelText(/Scheduled Date/i), "2026-12-29");
    await user.click(screen.getByRole("button", { name: "Request Swap" }));

    expect(state.swaps).toEqual([
      { source: "job-delivered", input: expect.objectContaining({
        assignedDumpsterId: "can-2",
        assignedDriverId: "drv-1",
        scheduledFor: expect.stringContaining("2026-12-29"),
      }) },
    ]);
    expect(close).toHaveBeenCalledOnce();
  });
});

describe("Job Details — disposable linked swap", () => {
  afterEach(() => {
    cleanup();
    state.pageJobs = null;
    state.detailLoad = null;
    state.pagePlacements = null;
    vi.unstubAllGlobals();
  });

  it("opens the real Swap button, books a replacement, hides duplicate requests, and shows the next swap", async () => {
    state.swaps = [];
    state.customers = customers;
    vi.stubGlobal("React", React); // Vitest uses the classic JSX transform for child components.
    const original: Job = {
      id: "job-delivered", reference: "#1073", customerId: "cust-1",
      address: "1 A St", phone: "702-555-0100", serviceType: "Delivery",
      dumpsterSize: "20 Yard", assignedDriverId: null, assignedTruckId: null,
      assignedDumpsterId: "can-1", scheduledFor: "2026-12-28T08:00:00Z",
      status: "complete", notes: "", salesRepId: null, photos: [], timeline: [],
    };
    const pending: Job = {
      ...original, id: "job-swap", reference: "#1073-1",
      serviceType: "Swap / Exchange", assignedDumpsterId: "can-2",
      swapRootJobId: original.id, swapOutgoingPlacementId: openPlacements[0].id,
      status: "pending",
    };
    // An older job is initially absent from the bounded dispatch snapshot.
    state.pageJobs = [jobs[1]];
    state.detailLoad = null;
    const params = Promise.resolve({ id: original.id });
    const page = (p = params) => (
      <React.Suspense fallback={<div>Loading</div>}>
        <JobDetailsPage params={p} />
      </React.Suspense>
    );
    let view!: ReturnType<typeof render>;
    await act(async () => { view = render(page()); });
    expect(screen.getByText("Loading job details…")).toBeInTheDocument();
    state.pageJobs = [original, jobs[1]];
    state.detailLoad = { id: original.id, status: "ready" };
    view.rerender(page());
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /^Swap$/ }));
    expect(screen.getByLabelText(/^Customer/i)).toHaveValue("Vegas GC");
    expect(screen.getByPlaceholderText("Enter address")).toHaveValue("1 A St");
    await user.selectOptions(screen.getByLabelText(/Replacement Container/i), "can-2");
    await user.type(screen.getByLabelText(/Scheduled Date/i), "2026-12-29");
    await user.click(screen.getByRole("button", { name: "Request Swap" }));
    await waitFor(() => expect(state.swaps).toEqual([
      { source: original.id, input: expect.objectContaining({ assignedDumpsterId: "can-2" }) },
    ]));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Request Swap" })).not.toBeInTheDocument());
    state.pageJobs = [original, pending];
    view.rerender(page());
    expect(screen.getByText("Swap Requested")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Swap$/ })).not.toBeInTheDocument();

    // Simulate the refreshed server snapshot after the database completes the exchange.
    state.pageJobs = [original, { ...pending, status: "complete" }];
    state.pagePlacements = [{
      ...openPlacements[0], id: "placement-2", dumpsterId: "can-2",
      deliveredJobId: pending.id,
    }];
    view.rerender(page());
    expect(screen.queryByRole("button", { name: /^Swap$/ })).not.toBeInTheDocument();
    state.detailLoad = { id: pending.id, status: "ready" };
    await act(async () => { view.rerender(page(Promise.resolve({ id: pending.id }))); });
    expect(await screen.findByRole("button", { name: /^Swap$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "#1073" })).toBeInTheDocument();
  });
});

describe("Historical swap correction", () => {
  afterEach(() => { cleanup(); state.pageJobs = null; state.detailLoad = null; state.pagePlacements = null; vi.unstubAllGlobals(); });
  it("records a completed exchange on a closed job without requesting live dispatch", async () => {
    vi.stubGlobal("React", React);
    state.customers = customers;
    state.swaps = [];
    state.pastSwaps = [];
    state.pagePlacements = [];
    state.pageJobs = [{
      id: "job-delivered", reference: "#1073", customerId: "cust-1",
      address: "1 A St", phone: "702-555-0100", serviceType: "Delivery",
      dumpsterSize: "20 Yard", assignedDriverId: null, assignedTruckId: null,
      assignedDumpsterId: "can-1", scheduledFor: "2026-08-01T12:00:00Z",
      status: "complete", notes: "", salesRepId: null, photos: [], timeline: [],
    }];
    state.detailLoad = { id: "job-delivered", status: "ready" };
    const params = Promise.resolve({ id: "job-delivered" });
    await act(async () => { render(<React.Suspense fallback={<div>Loading</div>}><JobDetailsPage params={params} /></React.Suspense>); });
    const user = userEvent.setup();
    expect(screen.queryByRole("button", { name: /^Swap$/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Record Past Swap" }));
    await user.selectOptions(screen.getByLabelText(/Replacement container/i), "can-3");
    fireEvent.change(screen.getByLabelText(/Actual swap date/i), { target: { value: "2026-09-01" } });
    expect(screen.getByLabelText(/Actual swap date/i)).toHaveValue("2026-09-01");
    await user.type(screen.getByLabelText(/Correction reason/i), "Missed work order");
    expect(screen.getByLabelText(/Correction reason/i)).toHaveValue("Missed work order");
    expect(screen.getByRole("button", { name: "Record Completed Swap" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Record Completed Swap" }));
    await waitFor(() => expect(state.pastSwaps).toEqual([["job-delivered", "can-3", "2026-09-01", "Missed work order"]]));
    expect(state.swaps).toEqual([]);
  });
});

describe("Lifetime completed work", () => {
  afterEach(() => { cleanup(); state.pageJobs = null; state.historyJobs = []; vi.unstubAllGlobals(); });
  it("loads old completed jobs independently of the dispatch window and filters by date range", async () => {
    vi.stubGlobal("React", React);
    state.customers = customers;
    state.pageJobs = [];
    state.historyCalls = [];
    state.historyJobs = [{
      id: "old-job", reference: "#9000", customerId: "cust-1", address: "1 A St",
      phone: "", serviceType: "Delivery", dumpsterSize: "20 Yard",
      assignedDriverId: null, assignedTruckId: null, assignedDumpsterId: null,
      scheduledFor: "2026-08-01T12:00:00Z", status: "complete", notes: "",
      salesRepId: null, photos: [], timeline: [{type:"completed",at:"2026-08-01T12:00:00Z"}],
    }];
    render(<JobsPage />);
    expect(await screen.findByText("1 completed jobs")).toBeInTheDocument();
    expect(screen.getAllByText("#9000").length).toBeGreaterThan(0);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("Completed jobs"), "range");
    const from = screen.getByLabelText("From");
    const through = screen.getByLabelText("Through");
    fireEvent.change(from, { target: { value: "2026-08-01" } });
    fireEvent.change(through, { target: { value: "2026-08-02" } });
    await waitFor(() => expect(state.historyCalls).toContainEqual(["2026-08-01","2026-08-02"]));
    expect(await screen.findByText("1 completed jobs")).toBeInTheDocument();
    fireEvent.change(from, { target: { value: "2026-08-02" } });
    await waitFor(() => expect(screen.queryAllByText("#9000")).toHaveLength(0));
    await user.click(screen.getByRole("button", { name: "All", exact: true }));
    expect(await screen.findByText(/1 lifetime completed jobs/)).toBeInTheDocument();
    expect(screen.getAllByText("#9000").length).toBeGreaterThan(0);
  });
});
