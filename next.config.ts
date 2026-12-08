import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@prisma/client", "cheerio"],
  // De scoreregels worden tijdens het draaien van schijf gelezen, dus moeten mee in de online versie.
  outputFileTracingIncludes: { "/api/**": ["./scoring.config.json"] },
};

export default nextConfig;
