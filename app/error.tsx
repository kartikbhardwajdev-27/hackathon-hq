"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6 pt-16">
      <h1 className="font-extrabold text-3xl">This screen stopped working</h1>
      <p>Nothing you saved is lost. Open the screen again to continue.</p>
      <Button variant="primary" onClick={reset}>
        Open it again
      </Button>
    </main>
  );
}
