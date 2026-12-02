import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.CENTRAL_BUILD_DIR ?? ".next",
  experimental: { cpus: 1, serverActions: { bodySizeLimit: "22mb" } },
};

export default nextConfig;
