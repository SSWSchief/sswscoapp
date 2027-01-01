import React from "react";
import {cleanup,render,screen,waitFor} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {WebsiteRequestAlertBar} from "./WebsiteRequestAlertBar";
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it("shows the outstanding count and links to the queue on the dashboard",async()=>{
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({total:3})));
 render(<WebsiteRequestAlertBar userId="staff" notificationIds={[]} showWhenEmpty/>);
 expect(await screen.findByRole("link",{name:"3 open website requests"})).toHaveAttribute("href","/dispatcher/dumpsters#website-requests");
 expect(screen.getByRole("button",{name:"Enable alert sound"})).toHaveAttribute("aria-pressed","false");
});
it("refreshes the count when a new notification arrives, without enabling sound",async()=>{
 let total=0;const fetcher=vi.fn(async()=>Response.json({total}));
 vi.stubGlobal("fetch",fetcher);
 const {rerender}=render(<WebsiteRequestAlertBar userId="staff" notificationIds={[]} showWhenEmpty/>);
 await screen.findByRole("link",{name:"0 open website requests"});
 total=1;
 rerender(<WebsiteRequestAlertBar userId="staff" notificationIds={["website-request:10000000-0000-4000-8000-000000000001:staff"]} showWhenEmpty/>);
 await screen.findByRole("link",{name:"1 open website requests"});
 expect(fetcher).toHaveBeenCalledTimes(2);
});
it("does not fabricate a zero count during a server failure",async()=>{
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({}, {status:503})));
 render(<WebsiteRequestAlertBar userId="staff" notificationIds={[]} showWhenEmpty/>);
 await waitFor(()=>expect(screen.getByRole("link",{name:"Website request count unavailable; open queue"})).toBeInTheDocument());
});
