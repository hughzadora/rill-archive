import {
  chmodSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { compileReadme } from "./compile";
import { collectFacts, readJson, readOrigin } from "./facts";
import { README } from "./paths";
import type { Diagnostic, OutputFile, ProjectInput } from "./types";
import { loadSchema, readInput, validateInput, validateProjectInput } from "./validate";

export type CompileOptions = { repoRoot: string };
export type CompileSuccess = { ok: true; outputs: [OutputFile]; diagnostics?: Diagnostic[] };
export type CompileFailure = { ok: false; diagnostics: Diagnostic[] };

function failure(code: string, message: string, path?: string): CompileFailure {
  return { ok: false, diagnostics: [{ code, severity: "error", path, message }] };
}

export function compile(
  input: ProjectInput,
  options: CompileOptions,
): CompileSuccess | CompileFailure {
  const validated = validateProjectInput(input);
  if (!validated.valid) return { ok: false, diagnostics: validated.diagnostics };
  const { facts, diagnostics } = collectFacts(input, options.repoRoot);
  if (!facts) return { ok: false, diagnostics };
  try {
    const content = compileReadme(input, facts.version, options.repoRoot);
    return { ok: true, outputs: [{ path: README, template: "readme", content }] };
  } catch (error) {
    return failure("readme-input-invalid", (error as Error).message, input.source);
  }
}

function outputUnsafe(): CompileFailure {
  return failure("output-unsafe", "root README.md must be a regular file", README);
}

function firstChangedLine(actual: Buffer, expected: Buffer): number {
  let line = 1;
  const length = Math.min(actual.length, expected.length);
  for (let index = 0; index < length && actual[index] === expected[index]; index += 1) {
    if (actual[index] === 10) line += 1;
  }
  return line;
}

export function check(
  input: ProjectInput,
  options: CompileOptions,
): CompileSuccess | CompileFailure {
  const result = compile(input, options);
  if (!result.ok) return result;
  try {
    const path = join(realpathSync(options.repoRoot), README);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) return failure("output-missing", "root README.md is missing; run the build", README);
    if (!stat.isFile()) return outputUnsafe();
    const actual = readFileSync(path);
    const expected = Buffer.from(result.outputs[0].content);
    if (actual.equals(expected)) return result;
    return failure(
      "output-stale",
      `differs from generated output at line ${firstChangedLine(actual, expected)}; rebuild from the Markdown source`,
      README,
    );
  } catch (error) {
    return failure("output-unreadable", (error as Error).message, README);
  }
}

function atomicReplace(root: string, output: OutputFile): Diagnostic[] {
  const path = join(root, README);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) return outputUnsafe().diagnostics;
  const temporary = mkdtempSync(join(root, ".rill-readme-"));
  try {
    const next = join(temporary, README);
    writeFileSync(next, output.content);
    if (stat) chmodSync(next, stat.mode & 0o777);
    renameSync(next, path);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  return [];
}

export function writeOutputs(
  outputs: OutputFile[],
  input: ProjectInput,
  options: CompileOptions,
): Diagnostic[] {
  const validation = validateProjectInput(input);
  if (!validation.valid) return validation.diagnostics;
  const [output] = outputs;
  if (outputs.length !== 1 || output?.path !== README || output.template !== "readme") {
    return failure("write-undeclared", "only the root README.md can be written", output?.path)
      .diagnostics;
  }
  try {
    return atomicReplace(realpathSync(options.repoRoot), output);
  } catch (error) {
    return failure("output-write-failed", (error as Error).message, README).diagnostics;
  }
}

export function verifyRepositoryMatch(input: ProjectInput, options: CompileOptions): Diagnostic[] {
  const origin = readOrigin(options.repoRoot);
  if (!origin)
    return failure(
      "origin-unreadable",
      "cannot read a GitHub checkout origin; refusing remote-facing work",
    ).diagnostics;
  if (origin !== input.repository) {
    return failure(
      "wrong-repository",
      `input declares ${input.repository} but the checkout origin is ${origin}; refusing remote-facing work`,
    ).diagnostics;
  }
  return [];
}

export { collectFacts, readJson, readOrigin, loadSchema, readInput, validateInput };
export type { Diagnostic, OutputFile, ProjectInput };
export type { Facts } from "./facts";
