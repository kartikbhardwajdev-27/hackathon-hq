import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { RegisterServiceWorker } from "@/components/RegisterServiceWorker";

export const metadata: Metadata = {
  title: "Hackathon HQ",
  description: "Passes, rooms, schedule and announcements for the CodeZen hackathon",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui", maxWidth: 720, margin: "0 auto", padding: 16 }}>
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
