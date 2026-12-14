import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { ToolchainSchema } from "@rill/standard";
import { readProject } from "../src/manifest";
import { bunVersion, qualityPins } from "../src/layout";
import versions from "./versions.json";

const project = readProject(process.cwd());
const { runtime, packages } = project.toolPins();

function requireExact(name: string, version: string) {
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) {
    throw new Error(`${name} must have an exact version, got ${version}`);
  }
}

function requireChecksum(tool: string, checksum: unknown) {
  if (typeof checksum !== "string" || !/^[0-9a-f]{64}$/.test(checksum)) {
    throw new Error(`${tool} must have a 64-hex-digit SHA-256, got ${checksum}`);
  }
}

// The Bun runtime version has one source: .bun-version. The type package and
// the packageManager pin must name it rather than drift on their own.
const bun = readFileSync(bunVersion, "utf8").trim();
for (const [name, version] of packages) {
  requireExact(name, version);
  if (name === "bun-types" && version !== bun) {
    throw new Error(`bun-types must match .bun-version ${bun}, got ${version}`);
  }
  const installed = JSON.parse(readFileSync(`node_modules/${name}/package.json`, "utf8"));
  if (installed.version !== version)
    throw new Error(`${name}: expected ${version}, run just install`);
  console.log(`${name} ${version}`);
}

const quality = JSON.parse(readFileSync(qualityPins, "utf8")) as Record<string, string>;
for (const [name, version] of Object.entries(versions)) {
  if (Object.hasOwn(quality, name)) throw new Error(`Duplicate tool pin: ${name}`);
  if (name.endsWith("-sha256")) {
    requireChecksum(name, version);
    continue;
  }
  requireExact(name, version);
}
for (const [name, version] of Object.entries(quality)) {
  if (name.endsWith("-sha256")) requireChecksum(name, version);
  else requireExact(name, version);
}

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
    ...Object.keys(versions).filter((name) => !name.endsWith("-sha256")),
    ...Object.keys(quality).filter((name) => !name.endsWith("-sha256")),
    runtime,
  ],
  compiledDistribution: true,
  pythonSource,
});

const api = project.apiPins();
if (api) {
  requireExact("zod", api.standardZod);
  if (api.zod !== api.standardZod) throw new Error("API must use the Standard Zod pin");
  requireExact("hono", api.hono);
  requireExact("@hono/zod-openapi", api.openapi);
}
