import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { ToolchainSchema } from "@rill/standard";

import versions from "./versions.json";

const {
  devDependencies,
  packageManager,
}: { devDependencies: Record<string, string>; packageManager: string } = JSON.parse(
  readFileSync("package.json", "utf8"),
);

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

const pythonSource =
  execFileSync("git", [
    "ls-files",
    "-z",
    "--cached",
    "--others",
    "--exclude-standard",
    "--",
    "*.py",
    "*.pyi",
    "*.pyw",
    "*.ipynb",
  ]).length > 0;
ToolchainSchema.parse({
  tools: [
    ...Object.keys(devDependencies).map((name) =>
      name === "@commitlint/cli" ? "commitlint" : name,
    ),
    ...Object.keys(versions),
    ...Object.keys(quality),
    packageManager.split("@")[0],
  ],
  compiledDistribution: true,
  pythonSource,
});
