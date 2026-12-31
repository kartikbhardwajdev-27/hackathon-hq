import { writeFileSync } from "node:fs";
import type { Browser, Page } from "@playwright/test";
import QRCode from "qrcode";
import { connect, demoEmail, must, setting, signIn } from "../../scripts/demo-project.ts";

/** Full access, used only to look up demo people and to move time forward. */
export const database = connect(setting("SUPABASE_SECRET_KEY"));

const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1360, height: 900 };

export async function openAs(browser: Browser, email: string, size: "phone" | "laptop" = "phone") {
  const context = await browser.newContext({ viewport: size === "phone" ? PHONE : LAPTOP });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(setting("DEMO_PASSWORD"));
  await page.getByRole("button", { name: "Sign in with password" }).click();
  await page.waitForURL((url) => url.pathname !== "/login" && url.pathname !== "/");
  return { page, context, errors };
}

export type OnDuty = { email: string; post: string };

/** Someone who is on duty right now, at a room or a checkpoint. */
export async function onDuty(kind: "room_id" | "checkpoint_id", post?: string): Promise<OnDuty> {
  let query = database
    .from("duty_shifts")
    .select(`user_id, ${kind}`)
    .not(kind, "is", null)
    .not("checked_in_at", "is", null)
    .is("ended_at", null)
    .gt("ends_at", new Date().toISOString())
    .limit(1);
  if (post) query = query.eq(kind, post);
  const [shift] = must(await query, "Find who is on duty") as Record<string, string>[];
  const { data } = await database.auth.admin.getUserById(shift.user_id);
  return { email: data.user?.email ?? "", post: shift[kind] };
}

export async function participant(number: number) {
  const row = must(
    await database
      .from("participants")
      .select("id, full_name, team_id, teams(name)")
      .eq("email", demoEmail(`p${number}`))
      .single(),
    "Find a participant",
  ) as unknown as { id: string; full_name: string; team_id: string; teams: { name: string } };
  return { ...row, email: demoEmail(`p${number}`), team: row.teams.name };
}

export async function roomOf(teamId: string): Promise<string> {
  const row = must(
    await database.from("room_allocations").select("room_id").eq("team_id", teamId).single(),
    "Find a room",
  );
  return row.room_id;
}

/** The signed pass, fetched the same way the participant's phone does it. */
export async function passFor(email: string, baseURL: string): Promise<string> {
  const { data } = await (await signIn(email)).auth.getSession();
  const response = await fetch(`${baseURL}/api/pass`, {
    headers: { Authorization: `Bearer ${data.session?.access_token}` },
  });
  return ((await response.json()) as { pass: string }).pass;
}

/** Makes a short video of a QR code, for the browser's pretend camera. */
export function filmQrCode(value: string, file: string) {
  const [width, height] = [640, 480];
  const { modules } = QRCode.create(value, { errorCorrectionLevel: "M" });
  const scale = Math.floor(400 / modules.size);
  const left = Math.floor((width - modules.size * scale) / 2);
  const top = Math.floor((height - modules.size * scale) / 2);
  const brightness = Buffer.alloc(width * height, 235);
  for (let y = 0; y < modules.size * scale; y++) {
    for (let x = 0; x < modules.size * scale; x++) {
      if (modules.get(Math.floor(y / scale), Math.floor(x / scale))) {
        brightness[(top + y) * width + left + x] = 16;
      }
    }
  }
  const colour = Buffer.alloc((width * height) / 2, 128);
  const frame = Buffer.concat([Buffer.from("FRAME\n"), brightness, colour]);
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420\n`);
  writeFileSync(file, Buffer.concat([header, ...Array.from({ length: 5 }, () => frame)]));
}

/** Waits until the saved copy of the app is ready for offline use. */
export async function readyForOffline(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}
