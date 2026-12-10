// Vercel's Node runtime compiles each file and keeps import specifiers as
// written, so api/ must import "./x.js" for native ESM. Locally the sources are
// still .ts, so map ".js" back to ".ts" when the .js file does not exist.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && specifier.endsWith(".js") && context.parentURL) {
    const tsUrl = new URL(`${specifier.slice(0, -3)}.ts`, context.parentURL);
    if (existsSync(fileURLToPath(tsUrl))) {
      // Do not force `format: "module"`: that would skip Node's TypeScript
      // type stripping, which keys off the .ts extension.
      return { url: tsUrl.href, shortCircuit: true };
    }
  }
  return next(specifier, context);
}
