import {beforeEach,afterEach,it,expect,vi} from "vitest";
const {from}=vi.hoisted(()=>({from:vi.fn()}));
vi.mock("@/lib/supabase/admin",()=>({createAdminClient:()=>({from})}));
const {GET}=await import("./route");
const token="a".repeat(64);
const request=(t:string,s="")=>GET(new Request("https://example.test/api/roll-call-website-quotes"+s,{headers:{Authorization:"Bearer "+t}}));
beforeEach(()=>{vi.stubEnv("ROLL_CALL_QUOTES_TOKEN",token);from.mockReset()});afterEach(()=>vi.unstubAllEnvs());
it("requires dedicated integration credential",async()=>{expect((await request("wrong")).status).toBe(401);expect(from).not.toHaveBeenCalled()});
it("returns counts without details for badge",async()=>{const neq=vi.fn().mockResolvedValue({data:null,count:3,error:null});const select=vi.fn().mockReturnValue({neq});from.mockReturnValue({select});const r=await request(token,"?summary=1");expect(await r.json()).toEqual({total:3});expect(select).toHaveBeenCalledWith("id",{count:"exact",head:true});expect(neq).toHaveBeenCalledWith("status","closed")});
