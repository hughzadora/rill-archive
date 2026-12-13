import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const versions = {
  ...JSON.parse(readFileSync(resolve(import.meta.dir, "versions.json"), "utf8")),
  ...JSON.parse(
    readFileSync(
      resolve(import.meta.dir, "../packages/rill-compiler/quality/versions.json"),
      "utf8",
    ),
  ),
} as Record<string, string>;
const tool = process.argv[2];
const version = versions[tool];
if (version === undefined) {
  console.error(`unknown tool: ${tool ?? "(missing)"}`);
  process.exit(2);
}
console.log(version);
