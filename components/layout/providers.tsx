"use client";

import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { type ReactNode, useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { unlockSound } from "@/lib/alarm";
import { persistOptions, queryClient } from "@/lib/query";
import { isConfigured } from "@/lib/supabase";
import { syncClock } from "@/lib/time";
import { SessionProvider } from "@/modules/session/session";

export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    void syncClock();
    window.addEventListener("online", syncClock);
    window.addEventListener("pointerdown", unlockSound);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(console.error);
    }
    return () => {
      window.removeEventListener("online", syncClock);
      window.removeEventListener("pointerdown", unlockSound);
    };
  }, []);

  if (!isConfigured) return <SetupNeeded />;
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <SessionProvider>{children}</SessionProvider>
      <Toaster />
    </PersistQueryClientProvider>
  );
}

function SetupNeeded() {
  return (
    <main className="mx-auto max-w-prose p-6">
      <h1 className="font-extrabold text-2xl">Supabase is not connected yet</h1>
      <p className="mt-2">
        Copy <code>.env.example</code> to <code>.env.local</code>, add the project URL and
        publishable key, and restart. The steps are in <code>docs/setup.md</code>.
      </p>
    </main>
  );
}
