#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const webRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const nextBin = path.join(
  webRoot,
  "node_modules",
  "next",
  "dist",
  "bin",
  "next",
);

// Next 16 rewrites these checked-in generated inputs when it type-checks. The
// launcher used to repair them only after `npm run build` returned; moving the
// restore here also protects direct `npm run build` invocations.
const generatedPaths = [
  path.join(webRoot, "next-env.d.ts"),
  path.join(webRoot, "tsconfig.json"),
];

function snapshot(path) {
  return readFileSync(path, "utf8");
}

function restore(path, contents) {
  writeFileSync(path, contents, "utf8");
}

function restoreAll(snapshots) {
  for (const [path, contents] of snapshots) restore(path, contents);
}

const snapshots = generatedPaths
  .filter((path) => process.env.DEEPTUTOR_BUILD_SKIP_MISSING !== "1")
  .map((path) => [path, snapshot(path)]);

const isEntry =
  import.meta.url === pathToFileURL(process.argv[1] ?? "").href;

export { restoreAll };

if (isEntry) {
  // A production build regenerates its own route types. Old dev/alternate
  // output types can still reference removed pages; do not let those caches
  // become build inputs. The checked-in config is restored below.
  const tsconfigPath = path.join(webRoot, "tsconfig.json");
  const tsconfig = JSON.parse(readFileSync(tsconfigPath, "utf8"));
  tsconfig.include = (tsconfig.include ?? []).filter(
    (entry) => !/^\.next(?:[^/]*\/)/.test(entry),
  );
  const activeDist = process.env.DEEPTUTOR_NEXT_DIST_DIR || ".next";
  const staleOutputs = readdirSync(webRoot).filter(
    (entry) => (entry === ".next" || entry.startsWith(".next-")) && entry !== activeDist,
  );
  tsconfig.exclude = [...(tsconfig.exclude ?? []), ...staleOutputs, `${activeDist}/dev`];
  writeFileSync(tsconfigPath, JSON.stringify(tsconfig, null, 2) + "\n");
  const result = spawnSync(
    process.execPath,
    [nextBin, "build", ...process.argv.slice(2)],
    { cwd: webRoot, stdio: "inherit" },
  );
  restoreAll(snapshots);
  if (result.error) {
    console.error(result.error);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}
