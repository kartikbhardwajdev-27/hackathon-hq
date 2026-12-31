import { describe, expect, test } from "vitest";
import { readCsv } from "@/lib/csv";
import { toAppError } from "@/lib/errors";
import { canOpen, homeFor, NAVIGATION } from "@/lib/navigation";
import { formatClock, formatDuration, fromLocalInput, toLocalInput } from "@/lib/time";
import {
  importPrivateKey,
  importPublicKey,
  signPass,
  verifyPass,
} from "@/modules/attendance/pass-token";
import type { ScanResult } from "@/modules/attendance/scan-queue";
import { describe as describeScan } from "@/modules/attendance/use-scanner";
import { buildRota } from "@/modules/duty/rota";
import type { ScheduleItem } from "@/modules/event/feed";
import { currentPhase, percentBetween } from "@/modules/event/phase";
import { scheduleTemplate } from "@/modules/event/template";
import { type Result, withRanks } from "@/modules/judging/api";
import { toImportRows } from "@/modules/people/api";
import { allocateRooms, type Room, type Team } from "@/modules/rooms/allocate";
import { readRoomLines } from "@/modules/rooms/read-rooms";
import type { Role } from "@/modules/session/session";

describe("rooms", () => {
  const team = (id: string, size: number, room_id: string | null = null): Team => ({
    id,
    name: id,
    size,
    room_id,
  });
  const room = (id: string, capacity: number): Room => ({ id, name: id, building: null, capacity });

  test("1500 people in 375 teams fit into 38 rooms of 40 without overfilling", () => {
    const teams = Array.from({ length: 375 }, (_, i) => team(`t${i}`, 4));
    const rooms = Array.from({ length: 38 }, (_, i) => room(`r${i}`, 40));
    const plan = allocateRooms(teams, rooms);
    expect(plan.unplaced).toEqual([]);
    expect(new Set(plan.assignments.map((a) => a.team_id)).size).toBe(375);
    for (const { id, capacity } of rooms) {
      expect(plan.assignments.filter((a) => a.room_id === id).length * 4).toBeLessThanOrEqual(
        capacity,
      );
    }
  });

  test("teams keep their room, and only new or overflowing teams are placed", () => {
    const teams = [
      team("a", 4, "r1"),
      team("b", 3, "r1"),
      team("new", 2),
      team("gone", 1, "closed"),
    ];
    const plan = allocateRooms(teams, [room("r1", 6), room("r2", 9)]);
    const at = Object.fromEntries(plan.assignments.map((a) => [a.team_id, a.room_id]));
    expect(at).toEqual({ a: "r1", b: "r2", new: "r1", gone: "r2" });
  });

  test("a team that fits nowhere is reported", () => {
    expect(allocateRooms([team("big", 5)], [room("r", 4)])).toEqual({
      assignments: [],
      unplaced: ["big"],
    });
  });

  test("room lines can be pasted with or without a building", () => {
    expect(readRoomLines("Lab 1, Block B, 40\n\n Hall ,120 ")).toEqual([
      { name: "Lab 1", building: "Block B", capacity: 40 },
      { name: "Hall", building: null, capacity: 120 },
    ]);
    for (const bad of ["Lab 1", "Lab 1, many", "Lab 1, Block B, 0", ", 40", "a, b, c, 4"]) {
      expect(() => readRoomLines(bad), bad).toThrow("not complete");
    }
  });
});

describe("duty rota", () => {
  const rota = (people: number) =>
    buildRota({
      people: Array.from({ length: people }, (_, i) => `p${i}`),
      posts: Array.from({ length: 38 }, (_, i) => `r${i}`),
      startsAt: "2027-02-01T10:00:00Z",
      endsAt: "2027-02-02T10:00:00Z",
      shiftHours: 4,
      breakHours: 4,
    });

  test("76 coordinators cover 38 rooms for 24 hours, equally and with breaks", () => {
    const { shifts, uncovered } = rota(76);
    expect(uncovered).toEqual([]);
    expect(shifts).toHaveLength(38 * 6);
    for (let i = 0; i < 76; i++) {
      const mine = shifts.filter((s) => s.user_id === `p${i}`);
      expect(mine).toHaveLength(3);
      for (let j = 1; j < mine.length; j++) {
        const gap = Date.parse(mine[j].starts_at) - Date.parse(mine[j - 1].ends_at);
        expect(gap).toBeGreaterThanOrEqual(4 * 3_600_000);
        expect(mine[j].post_id).not.toBe(mine[j - 1].post_id);
      }
    }
  });

  test("a new rota during the event keeps shifts in progress", () => {
    const at = (hour: number) => new Date(Date.UTC(2027, 1, 1, hour)).toISOString();
    const started = [{ user_id: "a", post_id: "r1", starts_at: at(8), ends_at: at(12) }];
    const { shifts, uncovered } = buildRota({
      people: ["a", "b", "c"],
      posts: ["r1", "r2"],
      startsAt: at(8),
      endsAt: at(20),
      shiftHours: 6,
      breakHours: 0,
      started,
      now: Date.parse(at(10)),
    });
    expect(uncovered).toEqual([]);
    // Room 1 is taken over exactly when the current shift ends, and "a" is not on two duties.
    expect(shifts.find((s) => s.post_id === "r1")).toMatchObject({
      starts_at: at(12),
      ends_at: at(14),
    });
    const mine = shifts.filter((s) => s.user_id === "a");
    expect(mine.every((s) => Date.parse(s.starts_at) >= Date.parse(at(12)))).toBe(true);
    // Everything before now is left alone.
    expect(shifts.every((s) => Date.parse(s.ends_at) > Date.parse(at(10)))).toBe(true);
  });

  test("too few coordinators are reported, never hidden", () => {
    expect(rota(75).uncovered.length).toBeGreaterThan(0);
  });
});

describe("passes and scans", () => {
  const makeKeys = async () => {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ]);
    return {
      privateKey: await importPrivateKey(await crypto.subtle.exportKey("jwk", pair.privateKey)),
      publicKey: await importPublicKey(await crypto.subtle.exportKey("jwk", pair.publicKey)),
    };
  };

  test("a real pass verifies, and an edited or foreign one does not", async () => {
    const ours = await makeKeys();
    const theirs = await makeKeys();
    const pass = await signPass("participant-1", ours.privateKey);
    expect(await verifyPass(pass, ours.publicKey)).toBe("participant-1");
    expect(await verifyPass(pass.replace("1", "2"), ours.publicKey)).toBeNull();
    expect(await verifyPass(pass, theirs.publicKey)).toBeNull();
    for (const fake of ["", "nonsense", "a.b", "a.b.c", "https://example.com", "x.%%%"]) {
      expect(await verifyPass(fake, ours.publicKey), fake).toBeNull();
    }
  });

  const result = (extra: Partial<ScanResult>): ScanResult => ({
    scan_id: "1",
    status: "recorded",
    full_name: "Asha",
    team: "Alpha",
    previous: null,
    ...extra,
  });
  const gate = { id: "g", name: "Main gate", kind: "gate" } as const;
  const lunch = { id: "l", name: "Lunch", kind: "meal" } as const;
  const before = { direction: "in", at: "2027-02-01T10:00:00Z" } as const;

  test("each scan result is explained with the right urgency", () => {
    expect(describeScan(result({}), gate, "in")).toMatchObject({ tone: "ok", title: "Asha" });
    expect(describeScan(result({ previous: before }), gate, "out").tone).toBe("ok");
    expect(describeScan(result({ previous: before }), gate, "in")).toMatchObject({
      tone: "out",
      title: "Asha was already inside",
    });
    expect(
      describeScan(result({ status: "duplicate_meal", previous: before }), lunch, "in").title,
    ).toBe("Asha has already eaten");
    expect(describeScan(result({ status: "unknown" }), gate, "in").tone).toBe("late");
    expect(describeScan(result({ status: "not_allowed", full_name: null }), gate, "in").title).toBe(
      "Not saved",
    );
  });
});

describe("event", () => {
  const event = {
    name: "Hack",
    starts_at: "2027-02-01T10:00:00Z",
    ends_at: "2027-02-02T10:00:00Z",
    submissions_close_at: "2027-02-02T08:00:00Z",
  };
  const at = (time: string) => Date.parse(`2027-02-${time}Z`);
  const item = (title: string, starts_at: string, ends_at: string): ScheduleItem => ({
    id: title,
    title,
    kind: "hacking",
    location: null,
    starts_at: `2027-02-${starts_at}Z`,
    ends_at: `2027-02-${ends_at}Z`,
  });

  test("the board shows the right phase before, during and after", () => {
    const schedule = [
      item("Hacking", "01T10:00:00", "02T10:00:00"),
      item("Lunch", "01T13:00:00", "01T14:00:00"),
    ];
    expect(currentPhase(event, schedule, at("01T09:00:00"))).toMatchObject({
      state: "before",
      countdownTo: event.starts_at,
    });
    expect(currentPhase(event, schedule, at("01T13:30:00"))).toMatchObject({
      label: "Lunch",
      countdownTo: event.ends_at,
    });
    expect(currentPhase(event, schedule, at("01T15:00:00")).label).toBe("Hacking");
    expect(currentPhase(event, [], at("01T15:00:00")).label).toBe("In progress");
    expect(currentPhase(event, schedule, at("02T10:00:00")).state).toBe("finished");
  });

  test("the standard plan fills any event exactly, without gaps", () => {
    for (const ends_at of ["2027-02-02T10:00:00.000Z", "2027-02-02T22:00:00.000Z"]) {
      const plan = scheduleTemplate({ starts_at: "2027-02-01T10:00:00.000Z", ends_at });
      expect(plan[0].starts_at).toBe("2027-02-01T10:00:00.000Z");
      expect(plan.at(-1)?.ends_at).toBe(ends_at);
      for (let i = 1; i < plan.length; i++) expect(plan[i].starts_at).toBe(plan[i - 1].ends_at);
    }
  });

  test("times are shown and read back correctly", () => {
    expect([formatClock(3_661_000), formatClock(-5), formatClock(100 * 3_600_000)]).toEqual([
      "01:01:01",
      "00:00:00",
      "100:00:00",
    ]);
    expect([
      formatDuration(45 * 60_000),
      formatDuration(105 * 60_000),
      formatDuration(120 * 60_000),
    ]).toEqual(["45 min", "1h 45m", "2h"]);
    expect(fromLocalInput(toLocalInput(event.starts_at))).toBe("2027-02-01T10:00:00.000Z");
    expect([
      percentBetween(5, 0, 10),
      percentBetween(-1, 0, 10),
      percentBetween(99, 0, 10),
    ]).toEqual([50, 0, 100]);
  });
});

describe("people, judging and access to screens", () => {
  test("registration sheets work with different column names", () => {
    const rows = readCsv(
      '\ufeffTeam Name, Full Name ,Email ID,Mobile Number\r\nAlpha,"Singh, Asha", A@x.com ,98\r\n,,,\r\n',
    );
    expect(toImportRows(rows)).toEqual([
      {
        full_name: "Singh, Asha",
        email: "A@x.com",
        phone: "98",
        college: "",
        team: "Alpha",
        track: "",
      },
    ]);
  });

  test("equal averages share a rank, and unscored projects have none", () => {
    const result = (team: string, average: number | null): Result => ({
      team_id: team,
      team,
      track: null,
      title: team,
      judges: 1,
      scored: 1,
      average,
    });
    const ranks = withRanks([result("a", 30), result("b", 30), result("c", 20), result("d", null)]);
    expect(ranks.map((r) => r.rank)).toEqual([1, 1, 3, null]);
  });

  test("each role opens only its own screens", () => {
    const everyPath = [
      ...new Set(
        Object.values(NAVIGATION)
          .flat()
          .map((item) => item.href),
      ),
    ];
    const open = (role: Role) => everyPath.filter((path) => canOpen(role, path)).sort();
    expect(open("participant")).toEqual(["/help", "/now", "/pass", "/rest", "/team"]);
    expect(open("volunteer")).toEqual(["/duty", "/now", "/scan"]);
    expect(open("coordinator")).toEqual(["/duty", "/now", "/room"]);
    expect(open("judge")).toEqual(["/judging", "/now"]);
    expect(canOpen("admin", "/admin/people/badges")).toBe(true);
    for (const role of Object.keys(NAVIGATION) as Role[])
      expect(canOpen(role, homeFor(role))).toBe(true);
  });

  test("database errors become plain sentences and never leak details", () => {
    const say = (code: string, message = "x") => toAppError({ code, message }).message;
    expect(say("P0001", "Too soon after the last rest")).toBe("Too soon after the last rest");
    expect(say("42501", "Only admins can do this")).toBe("Only admins can do this");
    expect(say("42501", 'new row violates row-level security policy for table "teams"')).toBe(
      "You do not have access to do this.",
    );
    expect(say("XX000", "relation secret_table is broken")).not.toContain("secret_table");
    expect(toAppError(new TypeError("Failed to fetch")).message).toContain("No connection");
  });
});
