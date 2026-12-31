"use client";

import QRCode from "qrcode";
import { useMemo } from "react";

/** A QR code as one sharp vector shape. Always dark on white, so scanners can read it. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => {
    const { modules } = QRCode.create(value, { errorCorrectionLevel: "M" });
    let shape = "";
    for (let y = 0; y < modules.size; y++) {
      for (let x = 0; x < modules.size; x++) {
        if (modules.get(y, x)) shape += `M${x} ${y}h1v1h-1z`;
      }
    }
    return { size: modules.size, path: shape };
  }, [value]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`-4 -4 ${size + 8} ${size + 8}`}
      className="block h-auto w-full bg-white"
      shapeRendering="crispEdges"
    >
      <path d={path} fill="#000" />
    </svg>
  );
}
