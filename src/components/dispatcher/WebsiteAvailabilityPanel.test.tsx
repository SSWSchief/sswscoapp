import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebsiteAvailabilityPanel } from "./WebsiteAvailabilityPanel";
import { defaultWebsitePolicy } from "@/lib/website-availability";

const settings = {...defaultWebsitePolicy, revision:0, updated_at:"2027-01-01T19:00:00Z", updated_by_id:null};
const snapshot = {checkedAt:"2027-01-01T19:00:00Z", today:"2027-01-01", date:"2027-01-01", scheduledStops:0, settings,
  inventory:[{size:"20 Yard",total:2,yard:2,committed:0,unallocatedDemand:0,candidates:2},{size:"40 Yard",total:3,yard:3,committed:0,unallocatedDemand:0,candidates:3}]};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("dispatch website availability controls", () => {
  it("loads saved controls, edits reserve and date, and saves the policy", async () => {
    const fetchMock=vi.fn(async (_url: string, options?: RequestInit) => {
      if(options?.method==="PUT") return Response.json({settings:{...JSON.parse(String(options.body)),revision:1}});
      return Response.json(snapshot);
    });
    vi.stubGlobal("fetch",fetchMock);
    render(<WebsiteAvailabilityPanel />);
    const pause=await screen.findByLabelText("Pause all website rental requests");
    expect(pause).toBeChecked();
    const save=screen.getByRole("button",{name:"Save availability settings"});
    expect(save).toBeDisabled();
    fireEvent.click(pause);
    fireEvent.change(screen.getAllByLabelText("Containers reserved for swaps")[1],{target:{value:"2"}});
    fireEvent.change(screen.getByLabelText("Daily total service stops"),{target:{value:"3"}});
    fireEvent.change(screen.getByLabelText("Date to block"),{target:{value:"2027-01-03"}});
    fireEvent.click(screen.getByRole("button",{name:"Block date"}));
    expect(screen.getByRole("button",{name:"Unblock 2027-01-03"})).toBeInTheDocument();
    fireEvent.click(save);
    await screen.findByText("Dispatch settings saved.");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({requests_paused:false,reserve_40:2,daily_capacity:3,blocked_dates:["2027-01-03"],revision:0});
    expect(save).toBeDisabled();
  });
  it("fails closed if live settings cannot be fetched",async () => {
    vi.stubGlobal("fetch",vi.fn(async () => Response.json({}, {status:503})));
    render(<WebsiteAvailabilityPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Online requests must remain disabled");
    expect(screen.queryByRole("button",{name:"Save availability settings"})).not.toBeInTheDocument();
  });
  it("reports a conflicting save without claiming success",async () => {
    vi.stubGlobal("fetch",vi.fn(async (_url:string, options?:RequestInit) => options?.method==="PUT"
      ? Response.json({error:"Settings changed in another session. Refresh before saving."},{status:409}) : Response.json(snapshot)));
    render(<WebsiteAvailabilityPanel />);
    fireEvent.click(await screen.findByLabelText("Pause all website rental requests"));
    fireEvent.click(screen.getByRole("button",{name:"Save availability settings"}));
    await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Settings changed in another session"));
    expect(screen.queryByText("Dispatch settings saved.")).not.toBeInTheDocument();
  });
});
