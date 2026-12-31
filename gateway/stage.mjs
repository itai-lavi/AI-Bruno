import { build } from "esbuild";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const out = ".bruno-local/vercel";
mkdirSync(out + "/api", { recursive: true, mode: 0o700 });
const allowed = [
  "api",
  "package.json",
  "vercel.json",
  ".vercel",
  ".gitignore",
  ".vercelignore",
  ".env.local",
];
if (
  readdirSync(out).some((name) => !allowed.includes(name)) ||
  readdirSync(out + "/api").some((name) => name !== "collar.js")
) {
  throw Error(
    "Unexpected files in deployment directory. Review them before staging.",
  );
}
await build({
  entryPoints: ["gateway/cloud.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  external: ["ws"],
  outfile: out + "/api/collar.js",
});
const ws = createRequire(import.meta.url)("ws/package.json").version;
writeFileSync(
  out + "/package.json",
  JSON.stringify({ private: true, type: "module", dependencies: { ws } }),
);
writeFileSync(
  out + "/vercel.json",
  JSON.stringify({ functions: { "api/collar.js": { maxDuration: 200 } } }),
);
writeFileSync(out + "/.vercelignore", ".env*\n.gitignore\n");
console.log("Gateway ready in " + out);
