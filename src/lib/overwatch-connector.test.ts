// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleConnector } from "./overwatch-connector";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/lib/supabase/env", () => ({ getSupabasePublicEnv: () => ({ url: "https://example.invalid", publishableKey: "test-public-key" }) }));
vi.mock("@/lib/supabase/server", () => {
  const query = {
    select: () => query,
    eq: () => query,
    is: () => query,
    maybeSingle: async () => ({ data: { access_role: "admin" }, error: null }),
  };
  return {
    createClient: async () => ({
      auth: { getUser: async () => ({ data: { user: { id: "test-owner", email: "amarshall@sswsco.com" } }, error: null }) },
      from: () => query,
      rpc,
    }),
  };
});

const origin = "https://sswscoapp.vercel.app";
const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
const challenge = "A".repeat(43);
const target = origin + "/oauth/authorize?" + new URLSearchParams({
  client_id: "https://chatgpt.com/oauth/client.json",
  redirect_uri: callback,
  response_type: "code",
  code_challenge: challenge,
  code_challenge_method: "S256",
  state: "test-state",
  scope: "overwatch.read offline_access",
});
function consent(postOrigin: string) {
  return new Request(target, {
    method: "POST",
    headers: { origin: postOrigin, "content-type": "application/x-www-form-urlencoded" },
    body: "decision=allow",
  });
}

describe("Overwatch OAuth consent", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: true, error: null });
  });

  it("uses Roll Call's strict-origin policy so browser consent retains its origin", async () => {
    const response = await handleConnector(new Request(target));
    expect(response.status).toBe(200);
    expect(response.headers.get("referrer-policy")).toBe("strict-origin");
    expect(response.headers.get("content-security-policy")).toContain("form-action 'self' " + callback + ";");
    const content = await response.text();
    expect(content).toContain("Allow read-only access");
    expect(content).toContain("expires after 30 days of inactivity");
  });

  it("keeps the revoke page restricted to same-origin form submissions", async () => {
    const response = await handleConnector(new Request(origin + "/integrations/chatgpt"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toContain("form-action 'self';");
    expect(response.headers.get("content-security-policy")).not.toContain(callback);
  });

  it("allows explicit same-origin consent and returns to the approved callback", async () => {
    const response = await handleConnector(consent(origin));
    expect(response.status).toBe(303);
    const redirect = new URL(response.headers.get("location")!);
    expect(redirect.origin + redirect.pathname).toBe(callback);
    expect(redirect.searchParams.get("state")).toBe("test-state");
    expect(redirect.searchParams.get("code")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(rpc).toHaveBeenCalledWith("overwatch_connector_authorize", {
      code_digest: expect.stringMatching(/^[a-f0-9]{64}$/),
      pkce: challenge,
      requested_scopes: "overwatch.read offline_access",
    });
  });

  it.each(["null", "https://example.invalid"])("rejects unexpected origin %s", async (source) => {
    const response = await handleConnector(consent(source));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "invalid_origin" });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("Overwatch OAuth renewal", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: "overwatch.read", error: null });
  });

  function exchange(form: Record<string, string>) {
    return handleConnector(new Request(origin + "/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: "https://chatgpt.com/oauth/client.json", ...form }),
    }));
  }

  it("returns a refresh token even when the client requested only overwatch.read", async () => {
    const response = await exchange({ grant_type: "authorization_code", code: "B".repeat(43), code_verifier: "v".repeat(43), redirect_uri: callback });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      access_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      refresh_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      token_type: "Bearer",
      expires_in: 3600,
      scope: "overwatch.read",
    });
  });

  it("returns another rotating refresh token without expanding the granted scope", async () => {
    const response = await exchange({ grant_type: "refresh_token", refresh_token: "C".repeat(43) });
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.scope).toBe("overwatch.read");
    expect(result.refresh_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(result.refresh_token).not.toBe("C".repeat(43));
    expect(rpc).toHaveBeenCalledWith("overwatch_connector_exchange", expect.objectContaining({ grant_kind: "refresh_token" }));
  });

  it("does not issue credentials for invalid or revoked grants", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const response = await exchange({ grant_type: "refresh_token", refresh_token: "C".repeat(43) });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_grant" });
  });
});
