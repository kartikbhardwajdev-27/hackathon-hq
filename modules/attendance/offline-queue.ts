// Scans are saved on the device first, then synced. A scan leaves the queue only
// after the server confirms it, so losing the network never loses attendance.
import type { Scan, ScanResult } from "./types";

const DB_NAME = "hackathon-hq";
const STORE = "scans";
const REJECTED = "rejected"; // refused by the server, kept for an admin to review
const BATCH_SIZE = 100;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "id" });
      request.result.createObjectStore(REJECTED, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore, rejected: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction([STORE, REJECTED], mode);
      const request = action(transaction.objectStore(STORE), transaction.objectStore(REJECTED));
      transaction.oncomplete = () => resolve(request ? request.result : undefined);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function queueScan(scan: Omit<Scan, "id" | "scanned_at">): Promise<Scan> {
  const saved: Scan = {
    ...scan,
    id: crypto.randomUUID(),
    scanned_at: new Date().toISOString(),
  };
  await run("readwrite", (store) => store.put(saved));
  return saved;
}

/** Sends one batch. Call again while it returns a full batch. */
export async function syncScans(accessToken: string): Promise<ScanResult[]> {
  const batch =
    (await run<Scan[]>("readonly", (store) => store.getAll(null, BATCH_SIZE))) ?? [];
  if (batch.length === 0) return [];

  const response = await fetch("/api/scans/sync", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ scans: batch }),
  });
  if (!response.ok) throw new Error(`Sync failed (${response.status}), scans kept on device`);

  const { results } = (await response.json()) as { results: ScanResult[] };
  await run("readwrite", (store, rejected) => {
    for (const { scan_id, status } of results) {
      if (status === "unknown" || status === "not_allowed") {
        rejected.put({ ...batch.find((scan) => scan.id === scan_id), status });
      }
      store.delete(scan_id);
    }
  });
  return results;
}
