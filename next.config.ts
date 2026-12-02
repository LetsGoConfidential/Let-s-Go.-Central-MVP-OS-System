import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.CENTRAL_BUILD_DIR ?? ".next",
  experimental: { cpus: 1, serverActions: { bodySizeLimit: "52mb" } },
  async headers() {
    const headers = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];

    if (process.env.NODE_ENV === "production") {
      headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
    }

    return [{ source: "/:path*", headers }];
  },
};

export default nextConfig;
