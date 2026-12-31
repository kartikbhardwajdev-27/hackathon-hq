// Scans are saved on the device first, then synced. A scan leaves the queue only
// after the server confirms it, so losing the network never loses attendance.

export type Direction = "in" | "out";
export type Scan = {
  id: string; // created on this device, so retries are safe
  user_id: string; // the volunteer who scanned, in case a phone is shared
  participant_id: string;
  checkpoint_id: string;
  direction: Direction;
  scanned_at: string;
};
export type ScanResult = {
  scan_id: string;
  status: "recorded" | "already_synced" | "duplicate_meal" | "unknown" | "not_allowed";
  full_name: string | null;
  team: string | null;
  previous: { direction: Direction; at: string } | null;
};
export type RejectedScan = Scan & { status: ScanResult["status"] };

const DB_NAME = "hackathon-hq";
const WAITING = "scans";
const REJECTED = "rejected"; // refused by the server, kept for an admin to review
const BATCH_SIZE = 100;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(WAITING, { keyPath: "id" });
      request.result.createObjectStore(REJECTED, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (waiting: IDBObjectStore, rejected: IDBObjectStore) => IDBRequest<T> | undefined,
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction([WAITING, REJECTED], mode);
      const request = action(transaction.objectStore(WAITING), transaction.objectStore(REJECTED));
      transaction.oncomplete = () => resolve(request ? request.result : undefined);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function queueScan(scan: Omit<Scan, "id">): Promise<Scan> {
  const saved = { ...scan, id: crypto.randomUUID() };
  await run("readwrite", (waiting) => waiting.put(saved));
  return saved;
}

export async function waitingScans(userId: string): Promise<Scan[]> {
  const all = (await run<Scan[]>("readonly", (waiting) => waiting.getAll())) ?? [];
  return all
    .filter((scan) => scan.user_id === userId)
    .sort((a, b) => a.scanned_at.localeCompare(b.scanned_at));
}

export async function rejectedScans(): Promise<RejectedScan[]> {
  return (await run<RejectedScan[]>("readonly", (_, rejected) => rejected.getAll())) ?? [];
}

export const clearRejectedScans = () =>
  run("readwrite", (_, rejected) => {
    rejected.clear();
  });

/** Sends this person's waiting scans, oldest first, in batches of 100. */
export async function syncScans(
  userId: string,
  send: (batch: Omit<Scan, "user_id">[]) => Promise<ScanResult[]>,
): Promise<ScanResult[]> {
  const results: ScanResult[] = [];
  const scans = await waitingScans(userId);
  for (let start = 0; start < scans.length; start += BATCH_SIZE) {
    const batch = scans.slice(start, start + BATCH_SIZE);
    const answers = await send(batch.map(({ user_id: _, ...scan }) => scan));
    await run("readwrite", (waiting, rejected) => {
      for (const { scan_id, status } of answers) {
        if (status === "unknown" || status === "not_allowed") {
          rejected.put({ ...batch.find((scan) => scan.id === scan_id), status });
        }
        waiting.delete(scan_id);
      }
    });
    results.push(...answers);
  }
  return results;
}
