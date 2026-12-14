import { readFileSync } from "node:fs";
import { devDependencies } from "../package.json";
import versions from "./versions.json";

function requireExact(name: string, version: string) {
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) {
    throw new Error(`${name} must have an exact version, got ${version}`);
  }
}

for (const [name, version] of Object.entries(devDependencies)) {
  requireExact(name, version);
  const installed = JSON.parse(readFileSync(`node_modules/${name}/package.json`, "utf8"));
  if (installed.version !== version)
    throw new Error(`${name}: expected ${version}, run just install`);
  console.log(`${name} ${version}`);
}

const quality = JSON.parse(readFileSync("packages/rill-compiler/quality/versions.json", "utf8"));
for (const [name, version] of Object.entries(versions)) {
  if (Object.hasOwn(quality, name)) throw new Error(`Duplicate tool pin: ${name}`);
  requireExact(name, version);
}
requireExact("semgrep", quality.semgrep);
requireExact("oasdiff", quality.oasdiff);
