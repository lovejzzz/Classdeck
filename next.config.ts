import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The sandbox an assistant's own code runs in (lib/assistantcode) is WebAssembly it finds beside its own files:
  // left as it is in node_modules, not bundled.
  serverExternalPackages: ["quickjs-emscripten", "quickjs-emscripten-core"],
  // Basic protections: other sites can't frame Questhand, browsers don't guess file types,
  // and only this site may use the camera and microphone (for recording).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
