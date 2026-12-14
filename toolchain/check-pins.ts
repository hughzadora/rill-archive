import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { ToolchainSchema } from "@rill/standard";
import { readProject } from "../src/manifest";
import versions from "./versions.json";

const { runtime, packages } = readProject(process.cwd()).toolPins();

function requireExact(name: string, version: string) {
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) {
    throw new Error(`${name} must have an exact version, got ${version}`);
  }
}

for (const [name, version] of packages) {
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
    ...packages.map(([name]) => (name === "@commitlint/cli" ? "commitlint" : name)),
    ...Object.keys(versions),
    ...Object.keys(quality),
    runtime,
  ],
  compiledDistribution: true,
  pythonSource,
});

const standard = JSON.parse(readFileSync("packages/standard/package.json", "utf8"));
const api = JSON.parse(readFileSync("apps/api/package.json", "utf8"));
requireExact("zod", standard.dependencies.zod);
if (api.dependencies.zod !== standard.dependencies.zod)
  throw new Error("API must use the Standard Zod pin");
for (const name of ["hono", "@hono/zod-openapi"]) requireExact(name, api.dependencies[name]);
