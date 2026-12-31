"use client";

import { useEffect } from "react";

// Browsers allow sound only after the person has touched the page once.
let context: AudioContext | undefined;

export function unlockSound() {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
  } catch {
    // No sound on this device. The screen still shows every alert.
  }
}

function tone(frequency: number, start: number, length: number) {
  if (context?.state !== "running") return;
  const oscillator = context.createOscillator();
  const volume = context.createGain();
  oscillator.frequency.value = frequency;
  volume.gain.setValueAtTime(0.25, context.currentTime + start);
  volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + start + length);
  oscillator.connect(volume).connect(context.destination);
  oscillator.start(context.currentTime + start);
  oscillator.stop(context.currentTime + start + length);
}

export function playSuccess() {
  tone(880, 0, 0.12);
  navigator.vibrate?.(60);
}

export function playWarning() {
  tone(330, 0, 0.2);
  tone(262, 0.2, 0.3);
  navigator.vibrate?.([120, 60, 120]);
}

/** Rings every two seconds while it is active. */
export function useRinging(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const ring = () => {
      tone(784, 0, 0.25);
      tone(988, 0.3, 0.25);
      tone(784, 0.6, 0.25);
      navigator.vibrate?.([300, 100, 300]);
    };
    ring();
    const timer = setInterval(ring, 2000);
    return () => {
      clearInterval(timer);
      navigator.vibrate?.(0);
    };
  }, [active]);
}

/** Keeps the screen on, so alerts are seen and a pass stays readable. */
export function useWakeLock(active = true) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let stopped = false;
    const request = async () => {
      if (document.hidden) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped) void next.release();
        else lock = next;
      } catch {
        // Refused, usually because the battery is low.
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, [active]);
}
