import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The Kiln 3D engine and its renderer, kept as they came (public/kiln, lib/kiln).
    "public/kiln/**",
    "lib/kiln/**",
    // The pack openings' engine and scenes, written packed (lib/openings/*.js).
    "lib/openings/*.js",
    "pack-opening/**",
    // The cards' pictures, written packed (their K.use is no React hook).
    "components/finish/scenes/*.js",
    "components/finish/skins/*.js",
  ]),
]);

export default eslintConfig;
