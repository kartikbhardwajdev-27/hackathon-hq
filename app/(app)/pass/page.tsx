"use client";

import { Loaded } from "@/components/ui/load-state";
import { QrCode } from "@/components/ui/qr-code";
import { useWakeLock } from "@/lib/alarm";
import { type Home, usePass } from "@/modules/participant/home";
import { Registered } from "@/modules/participant/registered";

export default function PassPage() {
  return <Registered>{(home) => <Pass home={home} />}</Registered>;
}

function Pass({ home }: { home: Home }) {
  const pass = usePass(home.id);
  useWakeLock();
  return (
    <>
      <h1 className="sr-only">My pass</h1>
      <Loaded query={pass}>
        {(token) => (
          <article className="mx-auto w-full max-w-sm overflow-hidden rounded-panel border border-line bg-white text-[#172038]">
            {/* The slot at the top of a badge, where the lanyard goes through. */}
            <div className="grid h-14 place-items-center bg-marigold">
              <span className="h-2.5 w-16 rounded-full bg-[#172038]" />
            </div>
            <div className="px-6 pt-4">
              <QrCode value={token} label={`Entry pass for ${home.full_name}`} />
            </div>
            <div className="px-6 pt-3 pb-6 text-center">
              <p className="font-extrabold text-2xl leading-tight">{home.full_name}</p>
              <p className="mt-1 text-lg">{home.team ? home.team.name : "No team yet"}</p>
              {home.room && <p className="text-[#505b76]">{home.room.name}</p>}
            </div>
          </article>
        )}
      </Loaded>
      <p className="text-center text-muted">
        Show this at the gate and at meals. It works without internet once it has loaded.
      </p>
    </>
  );
}
