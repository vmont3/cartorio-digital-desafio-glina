import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = dirname(fileURLToPath(import.meta.url));
const cli = join(root, "..", "node_modules", "next", "dist", "bin", "next");
const env = { ...process.env };

const nextArgs = process.argv.slice(2);
// On Windows, use Next's official WebAssembly compiler; Turbopack needs native
// bindings there, so use Webpack. Vercel/Linux uses its native SWC build path.
if (process.platform === "win32") {
  env.NEXT_TEST_WASM_DIR = dirname(require.resolve("@next/swc-wasm-nodejs/package.json"));
  if (["dev", "build"].includes(nextArgs[0]) && !nextArgs.includes("--webpack")) {
    nextArgs.push("--webpack");
  }
}

const result = spawnSync(process.execPath, [cli, ...nextArgs], {
  cwd: join(root, ".."),
  env,
  stdio: "inherit",
  windowsHide: true,
});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
