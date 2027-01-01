import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultWebsitePolicy } from "@/lib/website-availability";

const state = {
  user: true, permission: true, revision: 0, fail: false,
  writes: 0, policy: {...defaultWebsitePolicy},
};
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {getUser: async () => ({data:{user:state.user ? {id:"dispatcher"} : null},error:null})},
    rpc: async () => ({data:state.permission,error:null}),
    from: (table: string) => ({
      update: (policy: typeof state.policy) => ({
        eq: () => ({
          eq: (_key: string, expected: number) => ({
            select: () => ({
              maybeSingle: async () => {
                if (table !== "website_availability_settings") throw Error("unexpected write");
                state.writes++;
                if (state.fail) return {data:null,error:{message:"failure"}};
                if (expected !== state.revision) return {data:null,error:null};
                state.policy=policy; state.revision++;
                return {data:{...policy,revision:state.revision},error:null};
              },
            }),
          }),
        }),
      }),
    }),
  }),
}));
const { PUT } = await import("./route");
const put = (body: unknown, origin="https://example.test") => PUT(new Request("https://example.test/api/website-availability", {
  method:"PUT",headers:{"Content-Type":"application/json",origin},body:JSON.stringify(body),
}));
beforeEach(() => {
  state.user=true; state.permission=true; state.revision=0; state.writes=0; state.fail=false; state.policy={...defaultWebsitePolicy};
});
describe("website availability settings endpoint", () => {
  const body={...defaultWebsitePolicy,reserve_40:2,revision:0};
  it("saves the policy without writing other tables", async () => {
    const response=await put(body);
    expect(response.status).toBe(200);
    expect((await response.json()).settings).toMatchObject({reserve_40:2,revision:1});
    expect(state.writes).toBe(1);
  });
  it("rejects unauthorized or non-dispatch users before writing", async () => {
    state.user=false;
    expect((await put(body)).status).toBe(401);
    state.user=true; state.permission=false;
    expect((await put(body)).status).toBe(403);
    expect(state.writes).toBe(0);
  });
  it("rejects cross-origin and malformed settings", async () => {
    expect((await put(body,"https://other.test")).status).toBe(403);
    expect((await put({...body,reserve_40:-1})).status).toBe(400);
    expect(state.writes).toBe(0);
  });
  it("does not overwrite a newer dispatch policy", async () => {
    state.revision=1;
    expect((await put(body)).status).toBe(409);
    expect(state.policy.reserve_40).toBe(0);
  });
  it("fails closed if persistence fails", async () => {
    state.fail=true;
    expect((await put(body)).status).toBe(503);
    expect(state.policy.reserve_40).toBe(0);
  });
});
