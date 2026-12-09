import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Opportunity Compass",
    short_name: "Compass",
    description: "Discover opportunities, understand requirements, and plan your next step.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0d0e19",
    theme_color: "#0d0e19",
    icons: [
      { src: "/icons/compass-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/compass-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/compass-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
