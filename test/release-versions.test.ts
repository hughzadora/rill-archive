import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const CHECK = join(process.cwd(), "scripts/check-release-versions.ts");
const BUN = process.execPath;
const compiler = "packages/rill-compiler";

function fixture(rootVersion: string | undefined, hostVersion: string | undefined) {
  const root = mkdtempSync(join(tmpdir(), "rill-plugin-version-"));
  const hostDirectory = join(root, "plugins/rill/.claude-plugin");
  mkdirSync(hostDirectory, { recursive: true });
  const rootManifest = {
    name: "rill",
    ...(rootVersion === undefined ? {} : { version: rootVersion }),
  };
  const hostManifest = {
    name: "rill",
    ...(hostVersion === undefined ? {} : { version: hostVersion }),
  };
  writeFileSync(join(root, "plugin.json"), JSON.stringify(rootManifest));
  writeFileSync(join(hostDirectory, "plugin.json"), JSON.stringify(hostManifest));
  mkdirSync(join(root, compiler), { recursive: true });
  writeFileSync(join(root, compiler, "package.json"), '{"version":"1.2.3"}');
  mkdirSync(join(root, "packages/standard"));
  writeFileSync(join(root, "packages/standard/package.json"), '{"version":"1.2.3"}');
  writeFileSync(
    join(root, "bun.lock"),
    `{workspaces:{"${compiler}":{version:"1.2.3",},"packages/standard":{version:"1.2.3"}}}`,
  );
  return root;
}

function runCheck(root: string) {
  return spawnSync(BUN, [CHECK], { cwd: root, encoding: "utf8" });
}

test("the version gate accepts one shared version", () => {
  const root = fixture("1.2.3", "1.2.3");
  try {
    const result = runCheck(root);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the version gate rejects a stale Bun workspace version", () => {
  const root = fixture("1.2.3", "1.2.3");
  try {
    writeFileSync(join(root, compiler, "package.json"), '{"version":"0.9.1"}');
    const result = runCheck(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${compiler}/package.json (0.9.1) and bun.lock (1.2.3)`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("plugin version gate rejects mismatched root and host manifests", () => {
  const root = fixture("1.2.3", "1.2.4");
  try {
    const result = runCheck(root);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      `plugin.json (1.2.3) and ${join(root, "plugins/rill/.claude-plugin/plugin.json")} (1.2.4)`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("plugin version gate rejects missing versions and names the affected manifest", () => {
  for (const { rootVersion, hostVersion, expectedPath } of [
    { rootVersion: undefined, hostVersion: "1.2.3", expectedPath: "plugin.json" },
    {
      rootVersion: "1.2.3",
      hostVersion: undefined,
      expectedPath: "plugins/rill/.claude-plugin/plugin.json",
    },
    { rootVersion: "", hostVersion: "1.2.3", expectedPath: "plugin.json" },
    {
      rootVersion: "1.2.3",
      hostVersion: "",
      expectedPath: "plugins/rill/.claude-plugin/plugin.json",
    },
  ]) {
    const root = fixture(rootVersion, hostVersion);
    try {
      const result = runCheck(root);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(expectedPath);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test("Standard version must match its own lockfile entry", () => {
  const root = fixture("1.2.3", "1.2.3");
  try {
    writeFileSync(join(root, "packages/standard/package.json"), '{"version":"0.0.101"}');
    const result = runCheck(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      "packages/standard/package.json (0.0.101) and bun.lock (1.2.3)",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("matching plugin mirrors cannot diverge from both packages", () => {
  const root = fixture("1.2.4", "1.2.4");
  try {
    const result = runCheck(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Version mismatch");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
