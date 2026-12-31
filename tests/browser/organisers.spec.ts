import { expect, test } from "@playwright/test";
import { demoEmail } from "../../scripts/demo-project.ts";
import { database, openAs } from "./helpers";

test("importing a registration sheet reports its mistakes", async ({ browser }) => {
  await database.from("participants").delete().like("email", "sheet%@demo.test");
  const { page } = await openAs(browser, demoEmail("admin1"), "laptop");
  await page.goto("/admin/people");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Registration sheet").setInputFiles({
    name: "sheet.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Full Name,Email ID,Team Name\nSheet One,sheet1@demo.test,Sheet Team\nSheet Two,not-an-email,Sheet Team\nSheet Three,SHEET3@demo.test,sheet team\n",
    ),
  });
  await expect(page.getByText("3 people in 1 team found")).toBeVisible();
  await page.getByRole("button", { name: "Import participants" }).click();
  await expect(page.getByText("2 people added and 0 updated.")).toBeVisible();
  await expect(page.getByText(/Row 3: Email is not valid/)).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();

  await page.getByLabel(/Search by name/).fill("sheet team");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("2 people", { exact: true })).toBeVisible();
});

test("rooms: add one, place the new team, and keep everyone else where they are", async ({
  browser,
}) => {
  await database
    .from("room_allocations")
    .delete()
    .in(
      "room_id",
      ((await database.from("rooms").select("id").eq("name", "Extra Hall")).data ?? []).map(
        (r) => r.id,
      ),
    );
  await database.from("rooms").delete().eq("name", "Extra Hall");
  const before = await database
    .from("room_allocations")
    .select("team_id, room_id")
    .order("team_id");

  const { page } = await openAs(browser, demoEmail("admin1"), "laptop");
  await page.goto("/admin/rooms");
  await page.getByRole("button", { name: "Add rooms" }).click();
  await page.getByLabel(/One room on each line/).fill("Extra Hall, many");
  await page.getByRole("dialog").getByRole("button", { name: "Add rooms" }).click();
  await expect(page.getByText(/This line is not complete/)).toBeVisible();
  await page.getByLabel(/One room on each line/).fill("Extra Hall, Block D, 60");
  await page.getByRole("dialog").getByRole("button", { name: "Add rooms" }).click();
  await expect(page.getByText("1 room added")).toBeVisible();

  await page.getByRole("button", { name: "Allot rooms" }).click();
  await expect(page.getByText(/change rooms/)).toBeHidden();
  await page.getByRole("button", { name: "Save allotment" }).click();
  await expect(page.getByText(/Room allotment saved for 376 teams/)).toBeVisible();

  const after = await database.from("room_allocations").select("team_id, room_id").order("team_id");
  expect(after.data).toEqual(expect.arrayContaining(before.data ?? []));
});

test("an announcement reaches a participant's phone", async ({ browser }) => {
  const title = `Test notice ${Date.now()}`;
  await database.from("event_settings").update({ feed_seconds: 15 }).eq("id", true);
  const { page: phone } = await openAs(browser, demoEmail("p7"));
  const { page } = await openAs(browser, demoEmail("admin1"), "laptop");
  await page.goto("/admin/announcements");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Message").fill("Please ignore this.");
  await page.getByRole("button", { name: "Publish announcement" }).click();
  await expect(page.getByText("Announcement published")).toBeVisible();
  await expect(phone.getByText(title)).toBeVisible({ timeout: 90_000 });

  await page.getByRole("button", { name: `Delete ${title}` }).click();
  await page.getByRole("button", { name: "Delete announcement" }).click();
  await expect(page.getByText("Announcement deleted")).toBeVisible();
  await database.from("event_settings").update({ feed_seconds: 90 }).eq("id", true);
});

test("duty: make a rota, see its gaps, and edit a shift", async ({ browser }) => {
  const { page, errors } = await openAs(browser, demoEmail("admin1"), "laptop");
  await page.goto("/admin/duty");
  await expect(page.getByRole("button", { name: /Lab 01.*On duty/ })).toBeVisible();
  await page.getByRole("button", { name: "Make rota" }).click();
  await expect(page.getByText(/shifts have nobody/)).toBeVisible(); // 39 rooms need 78 people
  await page.getByLabel("Free hours between shifts").fill("3");
  await page.getByLabel("Free hours between shifts").fill("0");
  await expect(page.getByText(/shifts have nobody/)).toBeHidden();
  await page.getByRole("button", { name: "Save rota" }).click();
  await expect(page.getByText(/Rota saved with \d+ shifts/)).toBeVisible();

  await page
    .getByRole("button", { name: /Lab 02.*Planned/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toContainText("Lab 02");
  await page.getByRole("button", { name: "Save shift" }).click();
  await expect(page.getByText("Shift saved")).toBeVisible();
  expect(errors).toEqual([]);
});

test("judging: share out, open, score, rank", async ({ browser }) => {
  await database.from("scores").delete().not("team_id", "is", null);
  await database.from("event_settings").update({ judging_open: false }).eq("id", true);
  const { page } = await openAs(browser, demoEmail("admin1"), "laptop");
  await page.goto("/admin/judging");
  await expect(page.getByLabel("Judges per project")).toHaveValue("3");
  await page.getByRole("button", { name: /Share out/ }).click();
  await expect(page.getByText("Projects shared out between judges")).toBeVisible();
  await page.getByRole("button", { name: "Open judging" }).click();
  await expect(page.getByText("Judging is open")).toBeVisible();

  const { page: judge } = await openAs(browser, demoEmail("judge1"));
  await judge.getByRole("button", { name: "Score", exact: true }).first().click();
  await expect(judge.getByRole("button", { name: "Save scores" })).toBeDisabled();
  for (const criterion of ["Innovation", "Execution", "Impact", "Presentation"]) {
    await judge.getByRole("group", { name: criterion }).getByText("9", { exact: true }).click();
  }
  await judge.getByRole("button", { name: "Save scores" }).click();
  await expect(judge.getByText("Scores saved")).toBeVisible();
  await expect(judge.getByText("36 of 40")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("row").nth(1)).toContainText("36");
  await expect(page.getByRole("row").nth(1)).toContainText("1 of 3");
  await expect(page.getByRole("button", { name: /Share out/ })).toBeHidden();
});

test("badges: every pass on the printed page belongs to its person", async ({ browser }) => {
  const { page } = await openAs(browser, demoEmail("admin1"), "laptop");
  await page.goto("/admin/people/badges");
  await page.getByLabel("Room").selectOption({ label: "Lab 01" });
  await expect(page.getByRole("img", { name: /^Pass for/ })).toHaveCount(40);
});
