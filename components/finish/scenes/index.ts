// Each collector card's picture, loaded when it is first worn: a shader, or a built scene (make), drawn by gl.js.
export const SCENES: Record<string, () => Promise<{ default: unknown }>> = {
  "cat": () => import("./cat.js"),
  "geode": () => import("./geode.js"),
  "library": () => import("./library.js"),
  "paper-canyon": () => import("./paper-canyon.js"),
  "bottle": () => import("./bottle.js"),
  "koi": () => import("./koi.js"),
  "cereus": () => import("./cereus.js"),
  "morpho": () => import("./morpho.js"),
  "movement": () => import("./movement.js"),
  "dragon-eye": () => import("./dragon-eye.js"),
};
