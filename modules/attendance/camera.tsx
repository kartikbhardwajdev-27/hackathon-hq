"use client";

import { Flashlight } from "lucide-react";
import QrScanner from "qr-scanner";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/panel";

const SAME_CODE_PAUSE = 4000;
const READ_SIZE = 800; // pixels, enough for a pass that fills a third of the picture

/** The camera view. It reports each code once, even while the pass stays in view. */
export function Camera({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const scanner = useRef<QrScanner>(null);
  const handler = useRef(onCode);
  const [problem, setProblem] = useState<string>();
  const [hasTorch, setHasTorch] = useState(false);

  useEffect(() => {
    handler.current = onCode;
  }, [onCode]);

  useEffect(() => {
    if (!video.current) return;
    let last = { code: "", at: 0 };
    const current = new QrScanner(
      video.current,
      ({ data }) => {
        const now = Date.now();
        if (data === last.code && now - last.at < SAME_CODE_PAUSE) return;
        last = { code: data, at: now };
        handler.current(data);
      },
      {
        preferredCamera: "environment",
        maxScansPerSecond: 8, // enough for a queue, and easy on the battery
        returnDetailedScanResult: true,
        // Read the whole picture. By default only the middle is read, and a pass
        // that is held close to the camera would be missed.
        calculateScanRegion: ({ videoWidth, videoHeight }) => {
          const shrink = Math.min(1, READ_SIZE / Math.max(videoWidth, videoHeight));
          return {
            x: 0,
            y: 0,
            width: videoWidth,
            height: videoHeight,
            downScaledWidth: Math.round(videoWidth * shrink),
            downScaledHeight: Math.round(videoHeight * shrink),
          };
        },
      },
    );
    scanner.current = current;
    let stopped = false;
    current
      .start()
      .then(async () => {
        const torch = await current.hasFlash();
        if (!stopped) setHasTorch(torch);
      })
      .catch(() => {
        if (!stopped) {
          setProblem("The camera could not start. Allow camera access in your browser settings.");
        }
      });
    return () => {
      stopped = true;
      current.destroy();
      scanner.current = null;
    };
  }, []);

  if (problem) {
    return (
      <Notice tone="late" title={problem}>
        You can still find people by name below.
      </Notice>
    );
  }
  return (
    <div className="relative overflow-hidden rounded-panel bg-board">
      <video
        ref={video}
        className="aspect-[4/3] w-full object-cover sm:aspect-video"
        playsInline
        muted
      />
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="aspect-square h-3/5 rounded-panel border-4 border-marigold" />
      </div>
      {hasTorch && (
        <Button
          className="absolute right-3 bottom-3"
          icon={<Flashlight className="size-5" />}
          onClick={() => void scanner.current?.toggleFlash()}
        >
          Light
        </Button>
      )}
    </div>
  );
}
