/** An error whose message can be shown to the person as it is. */
export class AppError extends Error {}

type DatabaseError = { message: string; code?: string; details?: string | null };

const OFFLINE = "No connection. Check your internet and try again.";

// Postgres error codes: https://www.postgresql.org/docs/current/errcodes-appendix.html
const BY_CODE: Record<string, string> = {
  "23503": "This is still in use, so it cannot be deleted.",
  "23505": "This name or email is already used.",
  "23514": "One of the values is not allowed. Check the form and try again.",
  "23P01": "This person already has a duty at the same time.",
  "22P02": "One of the values is not in the right format.",
  PGRST301: "Your login has expired. Sign in again.",
  PGRST303: "Your login has expired. Sign in again.",
};

export function toAppError(error: DatabaseError | Error): AppError {
  if (error instanceof AppError) return error;
  if (/fetch|network|load failed/i.test(error.message)) return new AppError(OFFLINE);
  const code = "code" in error ? error.code : undefined;
  if (code && BY_CODE[code]) return new AppError(BY_CODE[code]);
  // P0001 and 42501 carry messages written in our own database functions.
  if (code === "P0001") return new AppError(error.message);
  if (code === "42501") {
    return new AppError(
      /permission denied|row-level security/.test(error.message)
        ? "You do not have access to do this."
        : error.message,
    );
  }
  return new AppError("Something went wrong. Try again in a moment.");
}

/** Returns the data, or throws an error that is ready to show. */
export function unwrap<T>(result: { data: T; error: DatabaseError | null }): T {
  if (result.error) throw toAppError(result.error);
  return result.data;
}
