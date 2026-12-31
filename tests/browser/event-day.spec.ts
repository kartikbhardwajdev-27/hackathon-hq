import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, test } from "@playwright/test";
import { demoEmail } from "../../scripts/demo-project.ts";
import {
  database,
  filmQrCode,
  onDuty,
  openAs,
  participant,
  passFor,
  readyForOffline,
  roomOf,
} from "./helpers";

test("each role lands on its own screen and cannot open others", async ({ browser }) => {
  const people = [
    { email: demoEmail("p1"), home: "/now", closed: ["/admin", "/room", "/scan", "/judging"] },
    { email: (await onDuty("room_id")).email, home: "/room", closed: ["/admin", "/scan"] },
    {
      email: (await onDuty("checkpoint_id")).email,
      home: "/scan",
      closed: ["/admin/people", "/room"],
    },
    { email: demoEmail("judge1"), home: "/judging", closed: ["/admin/judging", "/pass"] },
    { email: demoEmail("admin1"), home: "/admin", closed: ["/pass"] },
  ];
  for (const { email, home, closed } of people) {
    const { page, context, errors } = await openAs(browser, email);
    await expect(page).toHaveURL(home);
    for (const path of closed) {
      await page.goto(path);
      await expect(page, `${email} at ${path}`).toHaveURL(home);
    }
    expect(errors).toEqual([]);
    await context.close();
  }
});

test("a wrong password is explained, and signing out clears the phone", async ({
  page,
  browser,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(demoEmail("p1"));
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in with password" }).click();
  await expect(page.getByText("The email or password is not correct.")).toBeVisible();

  const { page: phone } = await openAs(browser, demoEmail("p1"));
  await phone.goto("/pass");
  await expect(phone.getByRole("img", { name: /Entry pass/ })).toBeVisible();
  await phone.getByRole("button", { name: "Account" }).click();
  await phone.getByRole("button", { name: "Sign out" }).click();
  await expect(phone).toHaveURL("/login");
  const saved = await phone.evaluate(() => JSON.stringify(localStorage));
  expect(saved).not.toContain("Sharma");
  expect(saved).not.toContain("access_token");
});

test("the gate: a real pass is scanned by camera, online and offline", async ({ baseURL }) => {
  const person = await participant(3);
  const film = join(tmpdir(), "pass.y4m");
  filmQrCode(await passFor(person.email, baseURL ?? ""), film);
  await database.from("scans").delete().eq("participant_id", person.id);

  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${film}`,
    ],
  });
  const { data: gate } = await database
    .from("checkpoints")
    .select("id")
    .eq("name", "Main gate")
    .single();
  const { page, context } = await openAs(browser, (await onDuty("checkpoint_id", gate?.id)).email);
  await page.context().setOffline(false);
  await readyForOffline(page);

  await page.getByRole("button", { name: "Start scanning" }).click();
  await expect(page.getByText(person.full_name, { exact: true })).toBeVisible();
  await expect(page.getByText(`${person.team}. Going in.`)).toBeVisible();
  // The pass stays in front of the camera, so it is read again as a repeat.
  await expect(page.getByText(`${person.full_name} was already inside`)).toBeVisible();

  await context.setOffline(true);
  await page.getByText("Going out", { exact: true }).click();
  await expect(page.getByText("Valid pass, saved on this phone")).toBeVisible();
  await expect(page.getByText(/scans? waiting to be sent/)).toBeVisible();

  // Even a full reload without internet keeps the scanner and the waiting scans.
  await page.goto("/scan");
  await expect(page.getByText("You are offline")).toBeVisible();
  await expect(page.getByText(/scans? waiting to be sent/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("Every scan is sent")).toBeVisible({ timeout: 40_000 });

  const { data: scans } = await database
    .from("scans")
    .select("direction")
    .eq("participant_id", person.id)
    .order("scanned_at");
  expect(scans?.at(0)?.direction).toBe("in");
  expect(scans?.at(-1)?.direction).toBe("out");
  await browser.close();
});

test("a pass opens without internet", async ({ browser }) => {
  const { page, context } = await openAs(browser, demoEmail("p2"));
  await page.goto("/pass");
  await expect(page.getByRole("img", { name: /Entry pass/ })).toBeVisible();
  await readyForOffline(page);
  await page.waitForTimeout(1500); // the saved copy is written once a second
  await context.setOffline(true);
  await page.goto("/pass");
  await expect(page.getByRole("img", { name: /Entry pass/ })).toBeVisible();
  await page.goto("/now");
  await expect(page.getByText("Your room", { exact: true })).toBeVisible();
  await context.close();
});

test("a rest runs over: live alert, team alarm, and back", async ({ browser }) => {
  const person = await participant(5);
  const mate = await participant(6); // same team
  await database.from("rests").delete().eq("participant_id", person.id);
  await database.from("scans").delete().eq("participant_id", person.id);
  await database.from("notifications").delete().not("id", "is", null);
  await database.from("event_settings").update({ feed_seconds: 15 }).eq("id", true);

  const coordinator = await onDuty("room_id", await roomOf(person.team_id));
  const { page: staff } = await openAs(browser, coordinator.email);
  const row = staff.getByRole("listitem").filter({ hasText: person.full_name });
  await row
    .filter({ has: staff.getByRole("button", { name: "Start rest" }) })
    .first()
    .getByRole("button", { name: "Start rest" })
    .click();
  await expect(staff.getByText("Rest started")).toBeVisible();

  const { page: sleeper } = await openAs(browser, person.email);
  await sleeper.goto("/rest");
  await expect(sleeper.getByText("Rest time left")).toBeVisible();
  await expect(sleeper.getByText(/^01:59:/)).toBeVisible();
  const { page: friend } = await openAs(browser, mate.email);

  // Two hours pass.
  const { data: rest } = await database
    .from("rests")
    .update({ due_at: new Date(Date.now() - 1000).toISOString() })
    .eq("participant_id", person.id)
    .is("ended_at", null)
    .select("id")
    .single();
  // The server's own clock finds it, and the alert arrives without a reload.
  await expect(staff.getByLabel("Alerts").getByText("Rest limit exceeded")).toBeVisible({
    timeout: 75_000,
  });
  await expect(staff.getByRole("button", { name: "Stop the sound" })).toBeVisible();
  await staff.getByRole("button", { name: "Alarm the team" }).first().click();
  await expect(staff.getByText(/Alarm sent/)).toBeVisible();

  await expect(friend.getByRole("dialog", { name: "Rest time is over" })).toBeVisible({
    timeout: 90_000,
  });
  await friend.getByRole("button", { name: "Stop the sound" }).click();
  await expect(friend.getByRole("dialog")).toBeHidden();

  await staff
    .getByRole("button", { name: `${person.full_name.split(" ")[0]} is back` })
    .first()
    .click();
  await expect(staff.getByText("Rest ended")).toBeVisible();
  const { data: ended } = await database
    .from("rests")
    .select("ended_at, alarmed_at")
    .eq("id", rest?.id)
    .single();
  expect(ended?.ended_at).toBeTruthy();
  expect(ended?.alarmed_at).toBeTruthy();

  // The next rest is refused unless a reason is written down.
  await row
    .filter({ has: staff.getByRole("button", { name: "Start rest" }) })
    .first()
    .getByRole("button", { name: "Start rest" })
    .click();
  await expect(staff.getByText("Too soon after the last rest.")).toBeVisible();
  await staff.getByRole("button", { name: "Cancel" }).click();
  await database.from("event_settings").update({ feed_seconds: 90 }).eq("id", true);
});

test("an emergency reaches the coordinator and the organisers live", async ({ browser }) => {
  const person = await participant(9);
  await database.from("help_tickets").delete().not("id", "is", null);
  await database.from("notifications").delete().not("id", "is", null);
  const coordinator = await onDuty("room_id", await roomOf(person.team_id));
  const { page: staff } = await openAs(browser, coordinator.email);
  const { page: admin } = await openAs(browser, demoEmail("admin1"), "laptop");
  const { page: phone } = await openAs(browser, person.email);

  await phone.goto("/help");
  await phone.getByRole("button", { name: "Report an emergency" }).click();
  await phone.getByLabel("What happened, and where?").fill("Someone fainted near the door");
  await phone.getByRole("button", { name: "Send emergency alert" }).click();
  await expect(phone.getByText(/Alert sent/)).toBeVisible();

  for (const screen of [staff, admin]) {
    await expect(
      screen
        .getByLabel("Alerts")
        .getByText(/Someone fainted/)
        .first(),
    ).toBeVisible();
  }
  await staff.getByRole("button", { name: "Take it" }).first().click();
  await expect(staff.getByText("You took this request")).toBeVisible();
  await staff.getByRole("button", { name: "Resolve" }).first().click();
  await expect(staff.getByText("Request resolved")).toBeVisible();
  await phone.reload();
  await expect(phone.getByText("Resolved", { exact: true })).toBeVisible();
});

test("a team submits a project, and unsafe links are refused", async ({ browser }) => {
  const person = await participant(13);
  await database.from("submissions").delete().eq("team_id", person.team_id);
  const { page } = await openAs(browser, person.email);
  await page.goto("/team");
  await page.getByLabel("Project name").fill("Campus Compass");
  await page.getByLabel("Code link").fill("http://not-safe.example");
  await page.getByRole("button", { name: "Submit project" }).click();
  await expect(page.getByText("Project saved")).toBeHidden();
  await page.getByLabel("Code link").fill("https://github.com/example/compass");
  await page.getByRole("button", { name: "Submit project" }).click();
  await expect(page.getByText("Project saved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
});
