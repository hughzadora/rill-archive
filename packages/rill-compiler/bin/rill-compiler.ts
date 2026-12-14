#!/usr/bin/env bun
/**
 * rill-compiler CLI.
 *
 *   rill-compiler build --config <input.json> [--root <dir>]
 *   rill-compiler check --config <input.json> [--root <dir>]
 *   rill-compiler ... [--verify-remote]
 *
 * `build` renders and writes the declared outputs; `check` renders and
 * compares without writing. `--verify-remote` additionally proves the
 * checkout's origin is the repository the input document names; use it
 * for any remote-facing operation, not for ordinary rendering.
 *
 * Exit codes: 0 ok, 1 diagnostics, 2 usage error. Diagnostics are structured
 * lines: code<TAB>path<TAB>message.
 */
import { realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { README } from "../src/paths";
import {
  check,
  compile,
  readInput,
  verifyRepositoryMatch,
  writeOutputs,
  type Diagnostic,
} from "../src/index";

const packageRoot = resolve(import.meta.dir, "..");

function printDiagnostics(diagnostics: Diagnostic[]): void {
  for (const d of diagnostics) {
    const level = d.severity === "warning" ? "WARN" : "FAIL";
    console.error(`${level}\t${d.code}\t${d.path ?? "-"}\t${d.message}`);
  }
}

function usage(): number {
  console.error(
    "usage: rill-compiler <build|check> --config <input.json> [--root <dir>] [--verify-remote]",
  );
  return 2;
}

function readArguments(args: string[]): {
  command?: "build" | "check";
  config?: string;
  root: string;
  verifyRemote: boolean;
} {
  const [command, ...rest] = args;
  if (command !== "build" && command !== "check")
    return { root: process.cwd(), verifyRemote: false };
  const configIndex = rest.indexOf("--config");
  if (configIndex < 0 || !rest[configIndex + 1])
    return { root: process.cwd(), verifyRemote: false };
  const rootIndex = rest.indexOf("--root");
  return {
    command,
    config: rest[configIndex + 1],
    root: rootIndex >= 0 && rest[rootIndex + 1] ? resolve(rest[rootIndex + 1]) : process.cwd(),
    verifyRemote: rest.includes("--verify-remote"),
  };
}

function runCommand(
  command: "build" | "check",
  config: string,
  repoRoot: string,
  verifyRemote: boolean,
): number {
  const validated = readInput(config, packageRoot);
  if (!validated.valid) {
    printDiagnostics(validated.diagnostics);
    return 1;
  }
  const input = validated.input;
  const options = { repoRoot };
  if (verifyRemote) {
    const diagnostics = verifyRepositoryMatch(input, options);
    if (diagnostics.length > 0) {
      printDiagnostics(diagnostics);
      return 1;
    }
  }
  const result = command === "build" ? compile(input, options) : check(input, options);
  if (!result.ok) {
    printDiagnostics(result.diagnostics);
    return 1;
  }
  printDiagnostics((result.diagnostics ?? []).filter(({ severity }) => severity === "warning"));
  return command === "build"
    ? reportBuild(result.outputs, input, options, config)
    : reportCheck(result.outputs);
}

function reportBuild(
  outputs: Parameters<typeof writeOutputs>[0],
  input: Parameters<typeof writeOutputs>[1],
  options: Parameters<typeof writeOutputs>[2],
  config: string,
): number {
  try {
    if (realpathSync(config) === join(realpathSync(options.repoRoot), README)) {
      printDiagnostics([
        {
          code: "output-unsafe",
          severity: "error",
          path: README,
          message: "the generated README cannot overwrite its input configuration",
        },
      ]);
      return 1;
    }
  } catch (error) {
    printDiagnostics([
      {
        code: "input-unreadable",
        severity: "error",
        path: config,
        message: (error as Error).message,
      },
    ]);
    return 1;
  }
  const diagnostics = writeOutputs(outputs, input, options);
  if (diagnostics.length > 0) {
    printDiagnostics(diagnostics);
    return 1;
  }
  for (const output of outputs) console.log(`ok\twritten\t${output.path}`);
  return 0;
}

function reportCheck(outputs: Array<{ path: string }>): number {
  for (const output of outputs) console.log(`ok\tcurrent\t${output.path}`);
  return 0;
}

function main(): number {
  const args = readArguments(process.argv.slice(2));
  if (!args.command || !args.config) return usage();
  return runCommand(args.command, args.config, args.root, args.verifyRemote);
}

process.exit(main());
