import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Diagnostic, ProjectInput } from "./types";

export type Facts = {
  version: string;
  maturity: string;
  statusMarkers: string[];
  name?: string;
};

export type FactResult = { facts?: Facts; diagnostics: Diagnostic[] };

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

function parseOrigin(url: string): string | null {
  const ssh = /^git@[^:]+:([^/]+)\/(.+?)(?:\.git)?$/.exec(url);
  if (ssh) return `${ssh[1]}/${ssh[2]}`;
  const https = /^https?:\/\/[^/]+\/([^/]+)\/(.+?)(?:\.git)?$/.exec(url);
  if (https) return `${https[1]}/${https[2]}`;
  return null;
}

function readVersionFact(
  path: string,
  reference: string,
): { version?: string; diagnostic?: Diagnostic } {
  try {
    const manifest = readJson(path) as Record<string, unknown>;
    if (typeof manifest.version === "string" && manifest.version.length > 0) {
      return { version: manifest.version };
    }
    return {
      diagnostic: {
        code: "fact-missing-version",
        severity: "error",
        path: reference,
        message: "version source manifest has no non-empty version field",
      },
    };
  } catch (error) {
    return {
      diagnostic: {
        code: "fact-unreadable-version-source",
        severity: "error",
        path: reference,
        message: `cannot read version source: ${(error as Error).message}`,
      },
    };
  }
}

function readMetadataFacts(
  path: string,
  reference: string,
): { facts?: Omit<Facts, "version">; diagnostic?: Diagnostic } {
  try {
    const meta = readJson(path) as {
      identity?: { name?: unknown; maturity?: unknown };
      readme_markers?: unknown;
    };
    if (typeof meta.identity?.maturity !== "string" || meta.identity.maturity.length === 0) {
      return {
        diagnostic: {
          code: "fact-missing-maturity",
          severity: "error",
          path: reference,
          message: "repo-metadata.json has no identity.maturity",
        },
      };
    }
    return {
      facts: {
        maturity: meta.identity.maturity,
        statusMarkers: Array.isArray(meta.readme_markers) ? meta.readme_markers.map(String) : [],
        name: typeof meta.identity.name === "string" ? meta.identity.name : undefined,
      },
    };
  } catch (error) {
    return {
      diagnostic: {
        code: "fact-unreadable-repo-metadata",
        severity: "error",
        path: reference,
        message: `cannot read repo metadata: ${(error as Error).message}`,
      },
    };
  }
}

export function collectFacts(input: ProjectInput, repoRoot: string): FactResult {
  const versionReference =
    input.references["version-source"] ?? input.references["package-manifest"];
  const metadataReference = input.references["repo-metadata"];
  const readRepo = (path: string) => resolve(join(repoRoot, path));
  const version = readVersionFact(readRepo(versionReference), versionReference);
  const metadata = readMetadataFacts(readRepo(metadataReference), metadataReference);
  const diagnostics = [version.diagnostic, metadata.diagnostic].filter(
    (diagnostic): diagnostic is Diagnostic => diagnostic !== undefined,
  );
  if (diagnostics.length > 0 || !version.version || !metadata.facts) return { diagnostics };
  return { facts: { version: version.version, ...metadata.facts }, diagnostics };
}

/** Resolve the checkout's origin without spawning git: read .git/config directly. */
export function readOrigin(repoRoot: string): string | null {
  try {
    const config = readFileSync(join(repoRoot, ".git", "config"), "utf8");
    const match = /\[remote "origin"\][^[]*url\s*=\s*(\S+)/.exec(config);
    return match ? parseOrigin(match[1]) : null;
  } catch {
    return null;
  }
}

export { readJson };
