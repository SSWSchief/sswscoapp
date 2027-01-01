import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const {rpc,deliver,after}=vi.hoisted(()=>({rpc:vi.fn(),deliver:vi.fn(),after:vi.fn()}));
vi.mock("next/server",()=>({after}));
vi.mock("@/lib/push/deliver",()=>({deliverPendingNotifications:deliver}));
vi.mock("@/lib/supabase/admin",()=>({createAdminClient:()=>({rpc})}));
const {GET,POST}=await import("./route");
const token="a".repeat(64);
const date="2027-01-05";
const payload={id:"43f387e3-b254-4cff-80d2-cf3208309270",kind:"delivery",name:"Fixture",phone:"7025551234",address:"100 Test Ave",city:"Las Vegas",date,size:"20 Yard"};
function post(body:unknown,auth=token){return POST(new Request("https://example.test/api/public-website-requests",{method:"POST",headers:{Authorization:"Bearer "+auth,"Content-Type":"application/json"},body:JSON.stringify(body)}))}
function get(auth=token){return GET(new Request("https://example.test/api/public-website-requests?date="+date,{headers:{Authorization:"Bearer "+auth}}))}
beforeEach(()=>{vi.stubEnv("WEBSITE_INTAKE_TOKEN",token);vi.stubEnv("WEBSITE_INTAKE_ENABLED","true");vi.useFakeTimers();vi.setSystemTime(new Date("2027-01-01T20:00:00Z"));rpc.mockReset();after.mockReset();deliver.mockReset();});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
describe("public website intake",()=>{
 it("fails closed when disabled or credential is wrong",async()=>{
  vi.stubEnv("WEBSITE_INTAKE_ENABLED","false");expect((await post(payload)).status).toBe(503);
  vi.stubEnv("WEBSITE_INTAKE_ENABLED","true");expect((await get("wrong")).status).toBe(503);expect(rpc).not.toHaveBeenCalled();
 });
 it("returns only public availability booleans",async()=>{
  rpc.mockResolvedValue({data:{delivery20:false,delivery40:true,serviceRequests:true,internalCount:4},error:null});
  expect(await (await get()).json()).toEqual({delivery20:false,delivery40:true,serviceRequests:true});
 });
 it("rejects invalid and out-of-area requests before invoking persistence",async()=>{
  for(const patch of [{city:"Reno"},{date:"2027-02-30"},{phone:"bad"},{kind:"swap",jobReference:""},{size:"80 Yard"}])
    expect((await post({...payload,...patch})).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();expect(after).not.toHaveBeenCalled();
 });
 it("creates only a pending request, preserving its ID",async()=>{
  rpc.mockResolvedValue({data:"accepted",error:null});
  expect((await post(payload)).status).toBe(202);expect(after).toHaveBeenCalledTimes(1);await after.mock.calls[0][0]();expect(deliver).toHaveBeenCalledWith(expect.anything(),payload.id);expect(rpc).toHaveBeenCalledWith("website_submit_request",{request_id:payload.id,request_payload:expect.objectContaining({phone:"+17025551234",kind:"delivery"})});
 });
 it("honors unavailability, duplicate collisions and spam limits",async()=>{
  for(const [data,status] of [["unavailable",409],["conflict",409],["rate_limited",429]] as const){
   rpc.mockResolvedValue({data,error:null});expect((await post(payload)).status).toBe(status);
  }
 });
 it("never confirms persistence errors or leaks internal errors",async()=>{
  rpc.mockResolvedValue({data:null,error:{message:"private diagnostic"}});const reply=await post(payload);
  expect(reply.status).toBe(503);expect(JSON.stringify(await reply.json())).not.toContain("diagnostic");
 });
});
