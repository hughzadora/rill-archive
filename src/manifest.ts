import { createStandard } from "@rill/standard";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export function readProject(root: string) {
  const read = (file: string) => JSON.parse(readFileSync(resolve(root, file), "utf8"));
  const manifest = read("package.json");
  const standard = createStandard(manifest);
  const { appCode, features } = standard.APP_SCHEMA;
  if (manifest.name !== appCode) throw new Error("Root name must match appCode");
  const units = {
    plugin: features.claudePlugin && "plugin.json",
    compiler: features.compiler && "packages/rill-compiler/package.json",
    standard: features.standard && "packages/standard/package.json",
  };
  function release(unit: keyof typeof units) {
    const file = units[unit];
    if (!file) throw new Error(`Disabled release unit: ${unit}`);
    const { name, version } = read(file);
    if (typeof name !== "string" || !name || typeof version !== "string" || !version)
      throw new Error(`Missing release identity: ${file}`);
    return { name: unit === "plugin" ? appCode : name, version };
  }
  function toolPins() {
    const dependencies: Record<string, string> = manifest.devDependencies;
    return {
      runtime: manifest.packageManager.split("@")[0] as string,
      packages: Object.entries(dependencies),
    };
  }
  function apiPins() {
    if (!features.api) return;
    const deps: Record<string, string> = read("apps/api/package.json").dependencies;
    return {
      standardZod: String(read("packages/standard/package.json").dependencies.zod),
      zod: deps.zod,
      hono: deps.hono,
      openapi: deps["@hono/zod-openapi"],
    };
  }
  return { standard, release, toolPins, apiPins };
}
