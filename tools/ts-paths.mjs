// Local tooling entry: `node --import ./tools/ts-paths.mjs ...`
// Lets Node resolve the `.js` import specifiers used inside api/ back to the
// `.ts` sources, so the same files that Vercel compiles also run locally.
import { register } from "node:module";

register("./ts-hooks.mjs", import.meta.url);
