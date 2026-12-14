import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "../src/index";
import type { ProjectInput } from "../src/types";

test("badges derive image URLs, destinations, and accessible text from declared facts", () => {
  const repoRoot = mkdtempSync(join(tmpdir(), "rill-badges-"));
  const input: ProjectInput = {
    schema_version: 3,
    source: "source.md",
    repository: "acme/widgets",
    version_source: "package.json",
    badges: {
      version: true,
      release: true,
      license: { spdx: "MIT", path: "LICENSE" },
      workflow: "ci.yaml",
    },
  };
  try {
    writeFileSync(join(repoRoot, "source.md"), "# Widgets\n\n{{rill:badges}}\n");
    writeFileSync(join(repoRoot, "package.json"), '{"version":"1.4.2-rc.1+build.004"}');
    writeFileSync(join(repoRoot, "LICENSE"), "MIT\n");
    mkdirSync(join(repoRoot, ".github/workflows"), { recursive: true });
    writeFileSync(join(repoRoot, ".github/workflows/ci.yaml"), "name: CI\n");
    const result = compile(input, { repoRoot });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const readme = result.outputs[0].content;
    expect(readme).toContain('href="https://github.com/acme/widgets/releases"');
    expect(readme).toContain(
      'src="https://img.shields.io/badge/version-1.4.2--rc.1%2Bbuild.004-blue" alt="Version 1.4.2-rc.1+build.004"',
    );
    expect(readme).toContain('href="https://github.com/acme/widgets/releases/latest"');
    expect(readme).toContain(
      'src="https://img.shields.io/github/v/release/acme/widgets" alt="Latest GitHub release"',
    );
    expect(readme).toContain('href="./LICENSE"');
    expect(readme).toContain(
      'src="https://img.shields.io/badge/license-MIT-blue" alt="License MIT"',
    );
    expect(readme).toContain('href="https://github.com/acme/widgets/actions/workflows/ci.yaml"');
    expect(readme).toContain(
      'src="https://img.shields.io/github/actions/workflow/status/acme/widgets/ci.yaml" alt="ci.yaml status"',
    );
  } finally {
    rmSync(repoRoot, { recursive: true, force: true });
  }
});
