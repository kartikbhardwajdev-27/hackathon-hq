import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hackathon HQ",
    short_name: "Hackathon HQ",
    description: "Pass, room, schedule, rest and duty for the CodeZen hackathon.",
    start_url: "/",
    display: "standalone",
    background_color: "#172038",
    theme_color: "#172038",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
