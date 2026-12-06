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
          // Always https once seen; no plugins, no <base> pointing elsewhere, framed only by itself. (Scripts and
          // connections aren't limited site-wide yet: what runs anyone's code is sandboxed with its own CSP.)
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "Content-Security-Policy", value: "object-src 'none'; base-uri 'self'; frame-ancestors 'self'" },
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
