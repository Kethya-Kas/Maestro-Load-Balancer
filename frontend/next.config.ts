import type { NextConfig } from "next";
import path from "path";

const SIDECAR = process.env.NEXT_PUBLIC_SIDECAR_URL ?? "http://localhost:8090";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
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
