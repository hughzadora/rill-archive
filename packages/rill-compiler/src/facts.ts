import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { localFile } from "./paths";
import type { Diagnostic, ProjectInput } from "./types";

export type Facts = { version: string };
export type FactResult = { facts?: Facts; diagnostics: Diagnostic[] };

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

const VERSION =
  /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$(?![\s\S])/;

function isVersion(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = VERSION.exec(value);
  return !!match && !match[1]?.split(".").some((part) => /^0[0-9]+$/.test(part));
}

export function collectFacts(input: ProjectInput, repoRoot: string): FactResult {
  try {
    const file = localFile(repoRoot, input.version_source);
    const manifest = readJson(file) as { version?: unknown } | null;
    const version = manifest?.version;
    if (!isVersion(version)) {
      throw new Error("version source must declare a version such as 1.2.3 or 1.2.3-rc.1");
    }
    return { facts: { version }, diagnostics: [] };
  } catch (error) {
    return {
      diagnostics: [
        {
          code: "version-source-invalid",
          severity: "error",
          path: input.version_source,
          message: (error as Error).message,
        },
      ],
    };
  }
}

export function readOrigin(repoRoot: string): string | null {
  try {
    const git = (args: string[]) =>
      spawnSync("git", ["-C", repoRoot, ...args], { encoding: "utf8" });
    const checkout = git(["rev-parse", "--show-toplevel"]);
    if (
      checkout.status !== 0 ||
      realpathSync(checkout.stdout.replace(/\r?\n$/, "")) !== realpathSync(repoRoot)
    ) {
      return null;
    }
    const remote = git(["remote", "get-url", "origin"]);
    if (remote.status !== 0) return null;
    const origin =
      /^(?:git@github\.com:|https?:\/\/github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$(?![\s\S])/i.exec(
        remote.stdout.replace(/\r?\n$/, ""),
      );
    return origin?.[1] ?? null;
  } catch {
    return null;
  }
}
