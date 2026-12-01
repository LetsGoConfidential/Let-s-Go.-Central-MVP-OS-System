import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: { cpus: 1, serverActions: { bodySizeLimit: "22mb" } },
};

export default nextConfig;
