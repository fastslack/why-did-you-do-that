/**
 * The three.js files the 3D view loads, as published path → file on disk.
 * The server serves them and `npm run build:site` copies them into docs/.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const ADDONS = [
  "postprocessing/EffectComposer.js", "postprocessing/RenderPass.js", "postprocessing/UnrealBloomPass.js",
  "postprocessing/OutputPass.js", "postprocessing/ShaderPass.js", "postprocessing/MaskPass.js", "postprocessing/Pass.js",
  "shaders/CopyShader.js", "shaders/LuminosityHighPassShader.js", "shaders/OutputShader.js",
];

export function threeFiles(from: string): Record<string, string> {
  const build = dirname(createRequire(from).resolve("three"));
  const files: Record<string, string> = { "vendor/three.module.min.js": join(build, "three.module.min.js") };
  for (const a of ADDONS) files[`vendor/addons/${a}`] = join(build, "..", "examples", "jsm", a);
  return files;
}
