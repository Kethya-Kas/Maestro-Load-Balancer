import type { NextConfig } from "next";

const SIDECAR = process.env.NEXT_PUBLIC_SIDECAR_URL ?? "http://localhost:8090";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/sidecar/:path*",
        destination: `${SIDECAR}/:path*`,
      },
    ];
  },
};

export default nextConfig;
