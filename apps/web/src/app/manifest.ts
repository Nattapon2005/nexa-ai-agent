import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NEXA Studio — AI Agent & Audio Workspace",
    short_name: "NEXA Studio",
    description: "แพลตฟอร์มผู้ช่วยอัจฉริยะ NEXA AI Agent และสตูดิโอควบคุมระบบเสียงแบบเรียลไทม์",
    start_url: "/",
    display: "standalone",
    background_color: "#090d10",
    theme_color: "#10b981",
    icons: [
      {
        src: "/icon",
        sizes: "64x64",
        type: "image/png",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}

