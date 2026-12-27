import { expect, test } from "@playwright/test";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

test("public entry routes anonymous users to authentication", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("heading", { name: /Welcome Back/i }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.locator("#login-password")).toHaveAttribute("type", "text");
});

// Password recovery depends on whether the project can actually send mail, and
// getting this wrong strands an employee waiting on an email that was never
// sent. Both states are asserted so neither can regress unnoticed.
test("password recovery matches the project's email capability", async ({
  page,
}) => {
  await page.goto("/login", { waitUntil: "networkidle" });
  const resetButton = page.getByRole("button", { name: "Forgot password?" });

  if (process.env.NEXT_PUBLIC_EMAIL_DELIVERY_ENABLED === "true") {
    await resetButton.click();
    await expect(
      page.getByText("Enter your email address first.", { exact: true }),
    ).toBeVisible();
    return;
  }

  // No SMTP: the control must not exist at all, and the screen must point the
  // employee at an administrator rather than imply a mail was sent.
  await expect(resetButton).toHaveCount(0);
  await expect(
    page.getByText(/Ask an administrator to issue you a new temporary password/),
  ).toBeVisible();
  await expect(page.getByText(/instructions were sent/i)).toHaveCount(0);
});
test("protected dispatch route redirects anonymous users", async ({ page }) => {
  await page.goto("/dispatcher/dashboard", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/login\?next=%2Fdispatcher%2Fdashboard/);
});
test("password-reset UI is reachable", async ({ page }) => {
  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { name: /password/i })).toBeVisible();
});

// Use local disposable origins, not a real OAuth account or external callback.
// Chromium enforces form-action across a POST -> 303 and can silently block
// the redirect even when the authorization code has already been created.
test("Overwatch consent can return to the approved OAuth callback", async ({ page }) => {
  const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
  const response = await page.request.get("/oauth/authorize");
  const csp = response.headers()["content-security-policy"];
  expect(csp).toContain("form-action 'self' " + callback);
  const regular = await page.request.get("/login");
  expect(regular.headers()["content-security-policy"]).toContain("form-action 'self';");
  expect(regular.headers()["content-security-policy"]).not.toContain(callback);

  const listen = (server: Server) => new Promise<string>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve("http://127.0.0.1:" + (server.address() as AddressInfo).port));
  });
  const close = (server: Server) => new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
  const recipient = createServer((_req, res) => res.end("Callback received"));
  let sender: Server | undefined;
  try {
    const destination = (await listen(recipient)) + "/callback";
    // Substitute the mock recipient for the verified production callback,
    // retaining the actual middleware's form-action and other directives.
    const fixturePolicy = csp.replace(callback, destination);
    let submittedOrigin: string | undefined;
    sender = createServer((req, res) => {
      if (req.method === "POST") {
        submittedOrigin = req.headers.origin;
        res.writeHead(303, { Location: destination });
        res.end();
      } else {
        res.writeHead(200, {
          "Content-Type": "text/html",
          "Content-Security-Policy": fixturePolicy,
          "Referrer-Policy": "strict-origin",
        });
        res.end('<form method="post"><button>Allow read-only access</button></form>');
      }
    });
    const source = await listen(sender);
    await page.goto(source);
    await page.getByRole("button", { name: "Allow read-only access" }).click();
    await expect(page).toHaveURL(destination);
    await expect(page.getByText("Callback received")).toBeVisible();
    expect(submittedOrigin).toBe(source);
  } finally {
    if (sender) await close(sender);
    await close(recipient);
  }
});
