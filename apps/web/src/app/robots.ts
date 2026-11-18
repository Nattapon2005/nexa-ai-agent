import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = process.env.NEXTAUTH_URL || "https://nexa-ai-agent-pyhr.onrender.com";
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/opengraph-image", "/twitter-image", "/icon", "/apple-icon"],
        disallow: ["/api/", "/admin"],
      },
    ],
    host: siteUrl,
  };
}
