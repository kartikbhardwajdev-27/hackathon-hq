export type Scan = {
  id: string; // created on the scanner, so retries are safe
  participant_id: string;
  checkpoint_id: string;
  direction: "in" | "out";
  scanned_at: string;
};

export type ScanResult = {
  scan_id: string;
  status: "recorded" | "already_synced" | "duplicate_meal" | "unknown" | "not_allowed";
};
