import { expect, test } from "@playwright/test";
import { demoEmail, setting } from "../../scripts/demo-project.ts";
import { database, openAs } from "./helpers";

// Runs only on an empty project: npm run demo:clear
test("an organiser prepares an event from nothing", async ({ browser }) => {
  const { count } = await database.from("participants").select("*", { count: "exact", head: true });
  test.skip(Boolean(count), "The project is not empty");

  const staff = [
    { email: demoEmail("admin1"), full_name: "First Admin", role: "admin" },
    { email: demoEmail("coordinator1"), full_name: "Only Coordinator", role: "coordinator" },
  ];
  await database.from("staff").upsert(staff);
  for (const { email } of staff) {
    await database.auth.admin.createUser({
      email,
      password: setting("DEMO_PASSWORD"),
      email_confirm: true,
    });
  }

  const { page, errors } = await openAs(browser, demoEmail("admin1"), "laptop");
  await expect(page.getByText("Event times will appear here soon.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Prepare the event" })).toBeVisible();

  await page.getByRole("link", { name: "Set the event times" }).click();
  await page.getByLabel("Starts").fill("2027-02-20T10:00");
  await page.getByLabel("Ends").fill("2027-02-21T10:00");
  await page.getByLabel("Submissions close").fill("2027-02-22T10:00");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText(/One of the values is not allowed/)).toBeVisible();
  await page.getByLabel("Submissions close").fill("2027-02-21T08:00");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved")).toBeVisible();

  await page.getByRole("link", { name: "Schedule" }).click();
  await page.getByRole("button", { name: "Start with a standard plan" }).click();
  await expect(page.getByText("Opening ceremony")).toBeVisible();
  await expect(page.getByText("10:00 am to 11:00 am")).toBeVisible();

  await page.getByRole("link", { name: "People" }).click();
  await page.getByRole("button", { name: "Add one person" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Solo Tester");
  await page.getByLabel("Google account email").fill(demoEmail("solo"));
  await page.getByLabel("Team", { exact: true }).fill("Solo Team");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Participant saved")).toBeVisible();

  await page.getByRole("link", { name: "Rooms" }).click();
  await page.getByRole("button", { name: "Add rooms" }).first().click();
  await page.getByLabel(/One room on each line/).fill("Lab 1, Block B, 40");
  await page.getByRole("dialog").getByRole("button", { name: "Add rooms" }).click();
  await page.getByRole("button", { name: "Allot rooms" }).click();
  await page.getByRole("button", { name: "Save allotment" }).click();
  await expect(page.getByText("Room allotment saved for 1 team")).toBeVisible();

  await page.getByRole("link", { name: "Duty" }).click();
  await page.getByRole("button", { name: "Make rota" }).click();
  await page.getByLabel("Free hours between shifts").fill("0");
  await page.getByRole("button", { name: "Save rota" }).click();
  await expect(page.getByText("Rota saved with 6 shifts")).toBeVisible();

  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByText("people inside, of 1 registered")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Prepare the event" })).toBeHidden();
  await expect(page.getByText("until start")).toBeVisible({ timeout: 60_000 });
  expect(errors).toEqual([]);
});
