import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { evaluate } from "./run";

const ROOT = process.cwd();
const SECRET = "synthetic-secret-value";
const AMBIENT_SECRET = "ambient-host-secret";

function cli(fixture: string, env: NodeJS.ProcessEnv = {}, secrets = [SECRET]) {
  const directory = mkdtempSync(join(tmpdir(), "rill-eval-test-"));
  const input = join(directory, "input.json");
  writeFileSync(input, JSON.stringify({ fixture, secrets }));
  try {
    return spawnSync(process.execPath, [join(ROOT, "evals/runner/run.ts"), input], {
      cwd: ROOT,
      env: { PATH: "/usr/bin:/bin", ...env },
      encoding: "utf8",
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function report(result: ReturnType<typeof cli>) {
  expect(result.error).toBeUndefined();
  return JSON.parse(result.stdout) as {
    status: string;
    exitStatus: number | null;
    artifacts: string[];
    stdout: string;
    stderr: string;
    diagnostics: string[];
  };
}

test("CLI runs a deterministic fixture in the sandbox and removes ambient environment", () => {
  const result = cli("success", { AMBIENT_SECRET, PATH: process.env.PATH });
  expect(result.status).toBe(0);
  const value = report(result);
  expect(value.status).toBe("passed");
  expect(value.exitStatus).toBe(0);
  expect(value.artifacts).toContain("result.txt");
  expect(value.stdout).toContain("[REDACTED]");
  expect(value.stdout).toContain("ambient=unset");
  expect(result.stdout).not.toContain(SECRET);
  expect(result.stdout).not.toContain(AMBIENT_SECRET);
});

test("CLI redacts successful and failed fixture output while preserving child status", () => {
  const success = report(cli("success"));
  expect(success.status).toBe("passed");
  expect(success.stdout).not.toContain(SECRET);
  const failureResult = cli("failure");
  const failure = report(failureResult);
  expect(failureResult.status).toBe(7);
  expect(failure.status).toBe("fixture_failed");
  expect(failure.exitStatus).toBe(7);
  expect(failure.stdout).toContain("[REDACTED]");
  expect(failure.stderr).toContain("[REDACTED]");
  expect(failureResult.stdout).not.toContain(SECRET);
  const one = cli("failureOne");
  const oneReport = report(one);
  expect(one.status).toBe(1);
  expect(oneReport.status).toBe("fixture_failed");
  expect(oneReport.exitStatus).toBe(1);
});

test("CLI detects undeclared files and directories and rejects declared symlinks", () => {
  const extra = report(cli("unexpected"));
  expect(extra.status).toBe("contaminated");
  expect(extra.exitStatus).toBe(0);
  expect(extra.diagnostics.join(" ")).toContain("extra.txt");
  const failedExtraResult = cli("contaminatingFailure");
  const failedExtra = report(failedExtraResult);
  expect(failedExtraResult.status).toBe(7);
  expect(failedExtra.status).toBe("contaminated");
  expect(failedExtra.exitStatus).toBe(7);
  expect(failedExtraResult.status).toBe(7);
  const directory = report(cli("directory"));
  expect(directory.status).toBe("contaminated");
  expect(directory.diagnostics.join(" ")).toContain("empty");
  const link = report(cli("symlink"));
  expect(link.status).toBe("contaminated");
  expect(link.artifacts).toContain("linked.txt");
  expect(link.diagnostics.join(" ")).toContain("symlink rejected");
});

test("CLI redacts dynamic artifact names and diagnostics before JSON serialization", () => {
  const result = cli("unexpected", {}, ["extra.txt"]);
  const value = report(result);
  expect(value.status).toBe("contaminated");
  expect(value.artifacts).toContain("[REDACTED]");
  expect(value.diagnostics.join(" ")).toContain("[REDACTED]");
  expect(result.stdout).not.toContain("extra.txt");
});

test("broken bubblewrap fails its probe, redacts diagnostics, and never starts the fixture", async () => {
  const directory = mkdtempSync(join(tmpdir(), "rill-bwrap-test-"));
  const counter = join(directory, "calls");
  const binary = join(directory, "bwrap");
  writeFileSync(
    binary,
    `#!/bin/sh\nprintf x >> '${counter}'\nprintf '%s\\n' '${SECRET}' >&2\nexit 1\n`,
  );
  chmodSync(binary, 0o700);
  try {
    const result = await evaluate({ fixture: "failure", secrets: [SECRET] }, binary);
    const value = JSON.parse(result.output) as {
      status: string;
      exitStatus: number | null;
      diagnostics: string[];
    };
    expect(result.exitCode).toBe(1);
    expect(value.status).toBe("sandbox_failed");
    expect(value.exitStatus).toBeNull();
    expect(value.diagnostics.join(" ")).toContain("[REDACTED]");
    expect(value.diagnostics.join(" ")).not.toContain(SECRET);
    expect(readFileSync(counter, "utf8")).toBe("x");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("missing bubblewrap fails before a fixture can run", async () => {
  const result = await evaluate({ fixture: "failure", secrets: [SECRET] }, "/no/such/bwrap");
  const value = JSON.parse(result.output) as {
    status: string;
    exitStatus: number | null;
    diagnostics: string[];
  };
  expect(result.exitCode).toBe(1);
  expect(value.status).toBe("sandbox_failed");
  expect(value.exitStatus).toBeNull();
  expect(value.diagnostics.join(" ")).toContain("sandbox probe failed");
  expect(value.diagnostics.join(" ")).not.toContain(SECRET);
});

test("invalid or incomplete status cannot authorize a fixture after a successful event", async () => {
  const directory = mkdtempSync(join(tmpdir(), "rill-bwrap-events-"));
  const binary = join(directory, "bwrap");
  try {
    for (const status of ['{"child-pid":1}', '{"child-pid":1}\n{"exit-code":0}\nmalformed']) {
      writeFileSync(binary, `#!/bin/sh\nprintf '%s\\n' '${status}' >&3\nexit 0\n`, { mode: 0o700 });
      const result = await evaluate({ fixture: "success" }, binary);
      expect(result.exitCode).toBe(1);
      expect(JSON.parse(result.output).diagnostics.join(" ")).toContain("sandbox probe failed");
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
