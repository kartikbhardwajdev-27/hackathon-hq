import { AppError } from "@/lib/errors";

/** Reads lines such as "Lab 1, Block B, 40". The building is optional. */
export function readRoomLines(lines: string) {
  return lines
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const parts = line.split(",").map((part) => part.trim());
      const capacity = Number(parts.at(-1));
      if (
        parts.length < 2 ||
        parts.length > 3 ||
        !parts[0] ||
        !Number.isInteger(capacity) ||
        capacity < 1
      ) {
        throw new AppError(`This line is not complete: "${line.trim()}"`);
      }
      return { name: parts[0], building: parts.length === 3 ? parts[1] || null : null, capacity };
    });
}
