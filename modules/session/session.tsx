"use client";

import type { Session } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { unwrap } from "@/lib/errors";
import { KEEP_OFFLINE, queryClient } from "@/lib/query";
import { supabase } from "@/lib/supabase";

export type Role = "participant" | "volunteer" | "judge" | "coordinator" | "admin";
export type Profile = { id: string; full_name: string; role: Role };

type SessionState =
  | { status: "loading" | "signed-out" }
  | { status: "error"; message: string; retry: () => void }
  | { status: "signed-in"; profile: Profile; email: string };

const SessionContext = createContext<SessionState>({ status: "loading" });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [login, setLogin] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    const { data } = supabase().auth.onAuthStateChange((_event, next) => setLogin(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = login?.user.id;
  const profile = useQuery({
    queryKey: ["profile", userId],
    enabled: Boolean(userId),
    meta: KEEP_OFFLINE,
    queryFn: async () =>
      unwrap(
        await supabase().from("profiles").select("id, full_name, role").eq("id", userId).single(),
      ) as Profile,
  });

  let state: SessionState = { status: "loading" };
  if (login === null) state = { status: "signed-out" };
  else if (login && profile.data) {
    state = { status: "signed-in", profile: profile.data, email: login.user.email ?? "" };
  } else if (login && profile.isError) {
    state = {
      status: "error",
      message: profile.error.message,
      retry: () => void profile.refetch(),
    };
  }

  return <SessionContext value={state}>{children}</SessionContext>;
}

export const useSession = () => useContext(SessionContext);

/** Only for screens inside the app shell, which always has someone signed in. */
export function useProfile(): Profile {
  const session = useSession();
  if (session.status !== "signed-in") throw new Error("useProfile needs a signed-in person");
  return session.profile;
}

export async function signInWithGoogle() {
  const { error } = await supabase().auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}/login`,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error) throw error;
}

/** Signs out on this device and removes everything it had saved. */
export async function signOut() {
  await supabase().auth.signOut({ scope: "local" });
  queryClient.clear();
  window.localStorage.removeItem("hackathon-hq-offline");
}

export async function accessToken(): Promise<string> {
  const { data } = await supabase().auth.getSession();
  return data.session?.access_token ?? "";
}
