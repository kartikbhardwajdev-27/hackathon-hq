import Papa from "papaparse";

/** Reads a CSV with a header row. Headers are matched in lower case, without spaces. */
export function readCsv(text: string): Record<string, string>[] {
  return Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.toLowerCase().replace(/[^a-z]/g, ""),
    transform: (value) => value.trim(),
  }).data;
}

/** Downloads rows as a CSV that Excel opens correctly. */
export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  // escapeFormulae stops a name such as "=HYPERLINK(...)" from running in Excel.
  const csv = Papa.unparse(rows, { escapeFormulae: true });
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
