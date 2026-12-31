"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Loading } from "@/components/ui/load-state";
import { Notice } from "@/components/ui/panel";
import { homeFor } from "@/lib/navigation";
import { supabase } from "@/lib/supabase";
import { EventBoard } from "@/modules/event/event-board";
import { signInWithGoogle, useSession } from "@/modules/session/session";

// Only for test and load-test projects. Leave it unset for the real event.
const PASSWORD_LOGIN = process.env.NEXT_PUBLIC_PASSWORD_LOGIN === "true";

export default function LoginPage() {
  const session = useSession();
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session.status === "signed-in") router.replace(homeFor(session.profile.role));
  }, [session, router]);

  useEffect(() => {
    // Google or Supabase returns here with a reason when a sign-in fails.
    if (new URLSearchParams(window.location.search).has("error")) {
      setError("The Google sign-in was not completed. Try again.");
      window.history.replaceState(null, "", "/login");
    }
  }, []);

  async function google() {
    setBusy(true);
    setError(undefined);
    try {
      await signInWithGoogle();
    } catch {
      setError("Google sign-in could not start. Check your connection and try again.");
      setBusy(false);
    }
  }

  async function password(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    const { error: failure } = await supabase().auth.signInWithPassword({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    if (failure) {
      setError(
        failure.code === "invalid_credentials"
          ? "The email or password is not correct."
          : "Sign-in failed. Wait a moment and try again.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[3fr_2fr]">
      <header className="flex flex-col justify-end bg-board px-5 pt-10 pb-4 sm:px-10 lg:pb-16">
        <div className="mx-auto w-full max-w-3xl">
          <EventBoard large />
        </div>
      </header>
      <main className="flex flex-col justify-start px-5 py-10 sm:px-10 lg:justify-center">
        <div className="mx-auto flex w-full max-w-sm flex-col gap-6">
          <div>
            <h1 className="font-extrabold text-3xl tracking-tight">Sign in to Hackathon HQ</h1>
            <p className="mt-2 text-muted">
              Use the Google account you registered with. You need to do this only once on this
              phone.
            </p>
          </div>
          {error && <Notice tone="late" title={error} />}
          {session.status === "error" && (
            <Notice
              tone="late"
              title={session.message}
              action={
                <Button size="small" onClick={session.retry}>
                  Try again
                </Button>
              }
            />
          )}
          {session.status === "signed-in" ? (
            <Loading label="Signing you in" />
          ) : (
            <Button variant="primary" size="large" busy={busy && !PASSWORD_LOGIN} onClick={google}>
              Continue with Google
            </Button>
          )}
          {PASSWORD_LOGIN && session.status !== "signed-in" && (
            <form onSubmit={password} className="flex flex-col gap-4 border-line border-t pt-6">
              <p className="font-semibold">Test accounts</p>
              <TextField label="Email" name="email" type="email" autoComplete="username" required />
              <TextField
                label="Password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
              <Button type="submit" busy={busy}>
                Sign in with password
              </Button>
            </form>
          )}
          <p className="text-muted text-sm">
            Trouble signing in? Go to the registration desk with a photo ID.
          </p>
        </div>
      </main>
    </div>
  );
}
