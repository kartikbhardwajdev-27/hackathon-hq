// Run against staging only:
//   k6 run -e BASE_URL=... -e TOKEN=... -e PARTICIPANT_ID=... -e CHECKPOINT_ID=... tests/load/checkin.k6.js
// TOKEN is a volunteer's access token. CHECKPOINT_ID must be a gate, not a meal.
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  scenarios: {
    everyone_opens_app: {
      executor: "ramping-arrival-rate",
      startRate: 200,
      timeUnit: "1s",
      preAllocatedVUs: 500,
      maxVUs: 2000,
      stages: [{ target: 200, duration: "10s" }],
      exec: "openApp",
    },
    gate_scanners: { executor: "constant-vus", vus: 10, duration: "15m", exec: "syncScans" },
  },
  thresholds: { http_req_failed: ["rate<0.01"], http_req_duration: ["p(95)<800"] },
};

export function openApp() {
  check(http.get(`${__ENV.BASE_URL}/schedule`), { "app opened": (r) => r.status === 200 });
  check(http.get(`${__ENV.BASE_URL}/api/feed`), { "feed loaded": (r) => r.status === 200 });
}

function uuid() {
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );
}

// Each scanner sends 5 scans every 30 seconds: 100 a minute across 10 scanners.
export function syncScans() {
  const scans = Array.from({ length: 5 }, () => ({
    id: uuid(),
    participant_id: __ENV.PARTICIPANT_ID,
    checkpoint_id: __ENV.CHECKPOINT_ID,
    direction: "in",
    scanned_at: new Date().toISOString(),
  }));
  const response = http.post(`${__ENV.BASE_URL}/api/scans/sync`, JSON.stringify({ scans }), {
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${__ENV.TOKEN}` },
  });
  check(response, { "scans saved": (r) => r.status === 200 });
  sleep(30);
}
