import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Set in the Dockerfile only: a self-contained server without node_modules.
  ...(process.env.STANDALONE && { output: "standalone" as const }),
  // googleapis uses Node.js streams – must run in Node.js runtime, not Edge
  serverExternalPackages: ["googleapis", "google-auth-library"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ]
  },
  experimental: {
    // The auth proxy buffers request bodies; raise the limit for PDF uploads.
    proxyClientMaxBodySize: "64mb",
  },
};

export default nextConfig;
