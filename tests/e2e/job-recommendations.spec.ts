import { expect, test } from "@playwright/test";

const applicant = {
  id: "00000000-0000-4000-8000-000000000017",
  aud: "authenticated", role: "authenticated", email: "job-seeker@example.test",
  app_metadata: { role: "applicant" }, user_metadata: { full_name: "Alex Morgan" },
  created_at: "2026-01-01T00:00:00Z",
};

const sourceApplication = {
  id: 101, job: 1001, job_title: "Original Software Position", status: "REJECTED",
  applied_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z",
};

const recommendedJob = {
  id: 9003, title: "Backend Application Engineer", company_name: "Example Systems",
  department: "Information Technology", location: "Mandaluyong", employment_type: "Full-time",
  salary_min: 35000, salary_max: 55000,
};

const pagination = (results: unknown[], extra: Record<string, unknown> = {}) => ({
  count: results.length, page: 1, page_size: 10, total_pages: 1,
  next: null, previous: null, results, ...extra,
});

test("rejected applicant can find, explore and open personalized roles", async ({ context, page, baseURL }) => {
  const session = {
    access_token: "valid-looking.access.token", refresh_token: "test-refresh-token",
    expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
    token_type: "bearer", user: applicant,
  };
  await context.addCookies([{
    name: "sb-127-auth-token",
    value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`,
    url: baseURL || "http://localhost:3100",
  }]);
  await page.routeWebSocket("ws://127.0.0.1:54321/**", socket => socket.close());
  await page.route("http://127.0.0.1:54321/auth/v1/user", route => route.fulfill({ json: applicant }));

  let recommendationRequests = 0;
  let jobsOpened = 0;
  let unavailableProfile = false;
  await page.route("http://127.0.0.1:8000/api/**", route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/applications/101/suggested-jobs/") {
      recommendationRequests += 1;
      if (unavailableProfile) return route.fulfill({ json: pagination([], { profile_available: false }) });
      if (url.searchParams.get("page") === "2") {
        return route.fulfill({ json: pagination([{
          job: { ...recommendedJob, id: 9004, title: "Support Developer" }, fit_rating: "POTENTIAL",
          reasons: ["Resume evidence relates to Python."], considerations: ["Check this requirement: Kubernetes."],
        }], { page: 2, count: 2, total_pages: 2, profile_available: true }) });
      }
      return route.fulfill({ json: pagination([{
        job: recommendedJob, fit_rating: "STRONG",
        reasons: ["Resume evidence relates to Python.", "Recorded education aligns with the listed qualification."],
        considerations: ["Check this requirement: Docker."],
      }], { count: 2, total_pages: 2, next: "/api/applications/101/suggested-jobs/?page=2", profile_available: true }) });
    }
    if (url.pathname === "/api/jobs/9003/") {
      jobsOpened += 1;
      return route.fulfill({ json: {
        ...recommendedJob, status: "PUBLISHED", description: "Build and maintain backend systems.", job_overview: "Build web services and support production software.",
        required_skills: ["Python"], preferred_skills: ["Docker"], minimum_experience: "2 years", education_requirement: "BS Computer Science",
      } });
    }
    if (url.pathname === "/api/applications/") return route.fulfill({ json: pagination([
      sourceApplication, { ...sourceApplication, id: 102, job: 1002, job_title: "Another Application", status: "UNDER_REVIEW" },
    ]) });
    if (url.pathname.includes("/notifications/")) return route.fulfill({ json: { notifications: [], unread_count: 0 } });
    return route.fulfill({ json: pagination([]) });
  });

  await page.goto("/careers?tab=MY_APPLICATIONS");
  const findJobs = page.getByRole("button", { name: "Find Better-Fit Jobs" });
  await expect(findJobs).toHaveCount(1);
  await expect(page.getByText("The hiring team has decided not to proceed", { exact: false })).toBeVisible();
  expect(recommendationRequests).toBe(0);
  await findJobs.click();
  await expect(page.getByRole("heading", { name: "Jobs that may be a better fit" })).toBeVisible();
  await expect(page.getByText(recommendedJob.title, { exact: true })).toBeVisible();
  await expect(page.getByText("Strong fit", { exact: true })).toBeVisible();
  await expect(page.getByText("Resume evidence relates to Python.", { exact: true })).toBeVisible();
  await expect(page.getByText("Check this requirement: Docker.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Load more recommendations" }).click();
  await expect(page.getByText("Support Developer", { exact: true })).toBeVisible();
  await expect(page.getByText("Potential fit", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath("recommendations.png"), fullPage: true, animations: "disabled", scale: "css" });
  await page.getByRole("button", { name: "View job details" }).first().click();
  await expect(page.getByRole("dialog")).toContainText(recommendedJob.title);
  await expect(page.getByRole("button", { name: "Apply this job" })).toBeVisible();
  expect(jobsOpened).toBeGreaterThanOrEqual(1);
  await page.getByRole("button", { name: "Apply this job" }).click();
  await expect(page.getByRole("dialog")).toContainText("First Name");
  await expect(page.getByRole("dialog")).toContainText(recommendedJob.title);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Jobs that may be a better fit" })).toBeVisible();

  await page.getByRole("button", { name: "Back to My Applications" }).click();
  unavailableProfile = true;
  await findJobs.click();
  await expect(page.getByRole("heading", { name: "Resume qualifications unavailable" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Explore Open Roles", exact: true })).toBeVisible();
});
