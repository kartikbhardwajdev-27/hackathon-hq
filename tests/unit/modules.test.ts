import { expect, test } from "vitest";
import { buildRota } from "@/modules/duty/rota";
import { rankTeams } from "@/modules/judging/ranking";
import { signPass, verifyPass } from "@/modules/passes/pass-token";
import { allocateRooms } from "@/modules/rooms/allocate";
import { formatTimeLeft, timeLeft } from "@/modules/schedule/timer";

test("1500 people in 375 teams fit into 38 rooms of 40 without overfilling", () => {
  const teams = Array.from({ length: 375 }, (_, i) => ({ id: `t${i}`, size: 4 }));
  const rooms = Array.from({ length: 38 }, (_, i) => ({ id: `r${i}`, capacity: 40 }));
  const plan = allocateRooms(teams, rooms);

  expect(plan.unplaced).toEqual([]);
  expect(new Set(plan.assignments.map((a) => a.team_id)).size).toBe(375);
  for (const room of rooms) {
    const people = plan.assignments.filter((a) => a.room_id === room.id).length * 4;
    expect(people).toBeLessThanOrEqual(room.capacity);
  }
});

test("a team that fits nowhere is reported", () => {
  const plan = allocateRooms([{ id: "big", size: 5 }], [{ id: "r", capacity: 4 }]);
  expect(plan).toEqual({ assignments: [], unplaced: ["big"] });
});

const rota = (people: number) =>
  buildRota({
    people: Array.from({ length: people }, (_, i) => `p${i}`),
    rooms: Array.from({ length: 38 }, (_, i) => `r${i}`),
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
      expect(mine[j].room_id).not.toBe(mine[j - 1].room_id);
    }
  }
});

test("a rota with too few coordinators reports the empty slots", () => {
  expect(rota(75).uncovered.length).toBeGreaterThan(0);
});

test("a real pass verifies, and an edited or foreign one does not", async () => {
  const makeKeys = async () => {
    const pair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
    );
    return {
      privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
      publicKey: await crypto.subtle.exportKey("jwk", pair.publicKey),
    };
  };
  const ours = await makeKeys();
  const theirs = await makeKeys();
  const pass = await signPass("participant-1", ours.privateKey);

  expect(await verifyPass(pass, ours.publicKey)).toBe("participant-1");
  expect(await verifyPass(pass.replace("1", "2"), ours.publicKey)).toBeNull();
  expect(await verifyPass(pass, theirs.publicKey)).toBeNull();
  expect(await verifyPass("nonsense", ours.publicKey)).toBeNull();
});

test("the timer corrects a wrong phone clock and stops at zero", () => {
  const phoneNow = Date.parse("2027-02-01T10:05:00Z"); // five minutes fast
  expect(formatTimeLeft(timeLeft("2027-02-01T11:00:00Z", -300_000, phoneNow))).toBe("01:00:00");
  expect(timeLeft("2027-02-01T09:00:00Z", 0, phoneNow)).toBe(0);
});

test("ranking averages judges instead of adding them", () => {
  const ranked = rankTeams([
    { team_id: "a", judge_id: "j1", points: 6 },
    { team_id: "a", judge_id: "j2", points: 6 },
    { team_id: "b", judge_id: "j1", points: 9 },
  ]);
  expect(ranked).toEqual([
    { team_id: "b", average: 9 },
    { team_id: "a", average: 6 },
  ]);
});
