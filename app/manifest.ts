import type { MetadataRoute } from "next";

// Icons still need to be added before phones will offer to install the app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hackathon HQ",
    short_name: "Hackathon HQ",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#111827",
  };
}
