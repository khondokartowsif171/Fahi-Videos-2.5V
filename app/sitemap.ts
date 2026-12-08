import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-12-05T00:00:00Z");
  return [
    {
      url: "https://fahi-videos.auraajenticai.cloud/",
      lastModified,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: "https://fahi-videos.auraajenticai.cloud/cut",
      lastModified,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: "https://fahi-videos.auraajenticai.cloud/motion",
      lastModified,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: "https://fahi-videos.auraajenticai.cloud/mcp-config",
      lastModified,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: "https://fahi-videos.auraajenticai.cloud/llms.txt",
      lastModified,
      changeFrequency: "weekly",
      priority: 0.7,
    },
  ];
}
