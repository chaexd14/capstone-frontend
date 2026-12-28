import { expect, test } from "@playwright/test";

test("landing page renders and remains within the viewport", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Find the job that fits your skills, not just your keywords.",
    })
  ).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(overflow).toBe(false);
});

test("landing page shows skeleton loader while open positions load instead of dummy data", async ({
  page,
}) => {
  let releaseJobs!: () => void;
  const jobsGate = new Promise<void>((resolve) => {
    releaseJobs = resolve;
  });

  await page.route("**/api/jobs/**", async (route) => {
    await jobsGate;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        count: 1,
        page: 1,
        page_size: 6,
        total_pages: 1,
        next: null,
        previous: null,
        results: [
          {
            id: 701,
            title: "Platform Security Engineer",
            department: "Information Technology",
            location: "Taguig / Hybrid",
            employment_type: "Full time",
            minimum_experience: "3+ yrs",
            education_requirement: "BS Computer Science",
            description: "Harden cloud infrastructure and review authentication flows.",
            job_overview:
              "Help safeguard recruitment pipelines and candidate privacy across core platform services.",
            required_skills: ["AppSec", "Python", "PostgreSQL"],
            preferred_skills: ["Kubernetes"],
            salary_min: 90000,
            salary_max: 130000,
            status: "PUBLISHED",
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.goto("/");

  const skeleton = page.getByRole("status", { name: "Loading open positions" });
  await expect(skeleton).toBeVisible();
  await expect(page.getByText("Senior Full-Stack Software Engineer")).toHaveCount(0);
  await expect(page.getByText("Senior Certified Public Accountant (CPA)")).toHaveCount(0);
  await expect(page.getByText("0 Open Roles")).toHaveCount(0);

  releaseJobs();

  await expect(skeleton).toBeHidden();
  await expect(page.getByRole("link", { name: "Platform Security Engineer" })).toBeVisible();
  await expect(page.getByText("1 Open Role", { exact: true })).toBeVisible();
});

test("landing page shows retryable error state instead of dummy jobs when job fetch fails", async ({
  page,
}) => {
  let attempts = 0;
  await page.route("**/api/jobs/**", async (route) => {
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ detail: "Temporary server error" }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        count: 1,
        page: 1,
        page_size: 6,
        total_pages: 1,
        next: null,
        previous: null,
        results: [
          {
            id: 702,
            title: "Data Platform Engineer",
            department: "Information Technology",
            location: "Remote",
            employment_type: "Full time",
            minimum_experience: "3+ yrs",
            education_requirement: "BS Computer Science",
            description: "Build reliable analytical pipelines.",
            job_overview: "Design trustworthy data pipelines supporting recruitment analytics.",
            required_skills: ["Python", "SQL", "dbt"],
            preferred_skills: [],
            salary_min: 80000,
            salary_max: 120000,
            status: "PUBLISHED",
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.goto("/");

  const errorBanner = page.getByRole("alert").filter({ hasText: "Unable to load open positions" });
  await expect(errorBanner).toBeVisible();
  await expect(page.getByText("Senior Full-Stack Software Engineer")).toHaveCount(0);

  await errorBanner.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("link", { name: "Data Platform Engineer" })).toBeVisible();
});
test("responses enforce a nonce-based content security policy", async ({ request }) => {
  const response = await request.get("/");
  expect(response.ok()).toBeTruthy();
  const policy = response.headers()["content-security-policy"];
  expect(policy).toContain("script-src 'self' 'nonce-");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain("http://127.0.0.1:54321");
  expect(policy).toContain("ws://127.0.0.1:54321");
});

test("authenticated careers survives an unavailable WebSocket transport", async ({
  context,
  page,
}) => {
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    role: "authenticated",
    email: "realtime-fallback@example.test",
    app_metadata: { role: "applicant" },
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  const fakeSession = {
    access_token: "valid-looking.access.token",
    refresh_token: "test-refresh-token",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    expires_in: 3600,
    token_type: "bearer",
    user,
  };
  const encodedSession = Buffer.from(JSON.stringify(fakeSession)).toString("base64url");
  await context.addCookies([{
    name: "sb-127-auth-token",
    value: `base64-${encodedSession}`,
    url: "http://localhost:3100",
  }]);
  await page.addInitScript(() => {
    class BlockedWebSocket {
      constructor() {
        throw new DOMException("The operation is insecure.", "SecurityError");
      }
    }
    Object.defineProperty(window, "WebSocket", { configurable: true, value: BlockedWebSocket });
  });
  await page.route("http://127.0.0.1:54321/auth/v1/user", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) })
  );
  await page.route("http://127.0.0.1:8000/api/**", (route) => {
    const body = route.request().url().includes("/notifications/")
      ? { notifications: [], unread_count: 0 }
      : { count: 0, page: 1, page_size: 20, total_pages: 0, next: null, previous: null, results: [] };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });

  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  await page.goto("/careers");
  await expect(page.getByRole("link", { name: "TalentMatch" })).toBeVisible();
  await expect(page.getByText("No positions found")).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("public routes tolerate stale auth cookies and expose session recovery", async ({
  request,
}) => {
  const staleCookie = "sb-127-auth-token.0=base64-stale-session";
  const careers = await request.get("/careers", {
    headers: { cookie: staleCookie },
  });
  expect(careers.ok()).toBeTruthy();

  const reset = await request.get("/auth/reset-session", {
    headers: { cookie: staleCookie },
    maxRedirects: 0,
  });
  expect([307, 308]).toContain(reset.status());
  expect(reset.headers()["location"]).toMatch(/\/careers$/);
  expect(reset.headers()["set-cookie"]).toContain("sb-127-auth-token.0=");
  expect(reset.headers()["set-cookie"]).toContain("Max-Age=0");

  const safeReturn = await request.get(
    "/auth/reset-session?next=%2Fcareers%3Ftab%3DBOOKMARK",
    {
      headers: { cookie: staleCookie },
      maxRedirects: 0,
    }
  );
  expect(safeReturn.headers()["location"]).toMatch(
    /\/careers\?tab=BOOKMARK$/
  );

  const externalReturn = await request.get(
    "/auth/reset-session?next=https%3A%2F%2Fevil.example",
    { maxRedirects: 0 }
  );
  expect(externalReturn.headers()["location"]).toMatch(/\/careers$/);
});

test("an invalid stored session recovers once and returns to the requested page", async ({
  context,
  page,
}) => {
  const fakeSession = {
    access_token: "invalid.access.token",
    refresh_token: "stale-refresh-token",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    expires_in: 3600,
    token_type: "bearer",
    user: {
      id: "00000000-0000-4000-8000-000000000000",
      aud: "authenticated",
      role: "authenticated",
      email: "safari-recovery@example.test",
    },
  };
  const encodedSession = Buffer.from(JSON.stringify(fakeSession)).toString(
    "base64url"
  );

  await context.addCookies([
    {
      name: "sb-127-auth-token",
      value: `base64-${encodedSession}`,
      url: "http://localhost:3100",
    },
  ]);
  await page.route("http://127.0.0.1:54321/auth/v1/user", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ code: "bad_jwt", message: "Invalid JWT" }),
    });
  });

  let recoveryRequests = 0;
  page.on("request", (request) => {
    if (request.url().includes("/auth/reset-session")) recoveryRequests += 1;
  });

  await page.goto("/careers");
  await expect.poll(() => recoveryRequests).toBe(1);
  await expect(page).toHaveURL(/\/careers$/);
  await expect
    .poll(async () =>
      (await context.cookies()).some((cookie) =>
        cookie.name.startsWith("sb-127-auth-token")
      )
    )
    .toBe(false);
});

test("redirected users receive an actionable authentication message", async ({ page }) => {
  await page.goto("/login?error=unauthorized");
  const notice = page.getByRole("alert").filter({ hasText: "Authentication Required" });
  await expect(notice.getByText("Authentication Required", { exact: true })).toBeVisible();
  await expect(notice.getByText(/authorized recruiter credentials/i)).toBeVisible();
});
