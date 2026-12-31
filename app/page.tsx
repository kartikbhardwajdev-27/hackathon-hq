"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/ui/load-state";
import { homeFor } from "@/lib/navigation";
import { useSession } from "@/modules/session/session";

/** Sends everyone to the right first screen for their role. */
export default function StartPage() {
  const session = useSession();
  const router = useRouter();
  useEffect(() => {
    if (session.status === "signed-in") router.replace(homeFor(session.profile.role));
    else if (session.status !== "loading") router.replace("/login");
  }, [session, router]);
  return (
    <main className="grid min-h-dvh place-items-center">
      <Loading label="Opening Hackathon HQ" />
    </main>
  );
}
