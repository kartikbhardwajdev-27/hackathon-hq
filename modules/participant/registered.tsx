"use client";

import type { ReactNode } from "react";
import { Loaded } from "@/components/ui/load-state";
import { EmptyState, Panel } from "@/components/ui/panel";
import { useSession } from "@/modules/session/session";
import { type Home, useHome } from "./home";

/** Shows a participant screen, or explains what to do if the login is not registered. */
export function Registered({
  live,
  children,
}: {
  live?: boolean;
  children: (home: Home) => ReactNode;
}) {
  const query = useHome({ live });
  const session = useSession();
  const email = session.status === "signed-in" ? session.email : "";
  return (
    <Loaded query={query}>
      {(home) =>
        home ? (
          children(home)
        ) : (
          <Panel flush>
            <EmptyState title="This account is not registered">
              {email} is not on the participant list. Sign out and use the Google account you
              registered with, or go to the registration desk.
            </EmptyState>
          </Panel>
        )
      }
    </Loaded>
  );
}
