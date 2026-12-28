import { expect, test } from "@playwright/test";

import {
  getJobOverview,
  getLegacyJobOverview,
  truncateJobOverview,
} from "../../src/lib/job-overview";

test("stored overview is preferred over responsibility text", () => {
  const job = {
    job_overview: "Join a collaborative team improving the hiring experience for applicants.",
    description: "Build APIs.\nReview code.",
    department: "Engineering",
  };
  expect(getJobOverview(job)).toBe(job.job_overview);
});

test("legacy jobs derive a readable overview from existing responsibilities", () => {
  const job = {
    job_overview: null,
    description: "• Maintain dependable platform services for recruiters and applicants\n• Review production health",
    department: "Engineering",
  };
  expect(getJobOverview(job)).toBe(
    "Maintain dependable platform services for recruiters and applicants."
  );
  expect(getLegacyJobOverview(job)).toBe(getJobOverview(job));
});

test("card overview truncation preserves a word boundary", () => {
  const summary = truncateJobOverview(
    "Join a collaborative engineering team building thoughtful tools for recruiters and applicants across the hiring journey.",
    70
  );
  expect(summary).toBe("Join a collaborative engineering team building thoughtful tools for…");
  expect(summary.length).toBeLessThanOrEqual(71);
});

test("public job cards render the recruiter-authored overview without horizontal overflow", async ({ page }) => {
  await page.route("**/api/jobs/**", async (route) => {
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
            id: 501,
            title: "Senior Full-Stack Software Engineer",
            department: "Information Technology",
            location: "Makati City, Metro Manila",
            employment_type: "Full time",
            minimum_experience: "5+ yrs",
            education_requirement: "BS Computer Science or related field",
            description:
              "Architect and maintain scalable Next.js and Python services.\nCollaborate with product and engineering leads on core platform delivery.",
            job_overview:
              "Join a product engineering team building dependable tools that help recruiters make structured, evidence-led hiring decisions.",
            required_skills: ["TypeScript", "React / Next.js", "Python", "PostgreSQL"],
            preferred_skills: ["Docker", "Tailwind CSS"],
            salary_min: 75000,
            salary_max: 110000,
            status: "PUBLISHED",
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          },
        ],
      }),
    });
  });

  await page.goto("/");
  await expect(
    page.getByText(/Join a product engineering team building dependable tools/).first()
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
  ).toBe(false);
});
