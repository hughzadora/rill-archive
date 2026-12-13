/**
 * Contract compatibility checking.
 *
 * Uses oasdiff for OpenAPI contract diffing and breaking change detection.
 * For CLI/SDK boundaries, compares the declared command and property shapes.
 *
 * The caller passes the root the paths resolve from and the oasdiff command.
 */
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const PACKAGE_ROOT = resolve(import.meta.dir, "../..");

export type Result = { ok: boolean; message: string };

/**
 * A consumer contract document. Paths resolve from the runner's root; an
 * unknown boundary or key is a config error rather than a silent skip.
 */
export type QualityContractConfig = {
  schema_version: 1;
  openapi?: { previous: string; current: string };
  cli?: { previous: string; current: string };
  sdk?: { previous: string; current: string };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Repository-relative paths resolve from `root`; absolute paths are used as given. */
function absPath(root: string, path: string): string {
  return isAbsolute(path) ? path : join(root, path);
}

export type OasdiffOptions = {
  /** Directory relative paths resolve from; defaults to the current directory. */
  root?: string;
  env?: NodeJS.ProcessEnv;
  command?: string;
  /** An empty oasdiff config; defaults to the one shipped with this package. */
  emptyConfig?: string;
};

/**
 * An intentionally empty oasdiff config. Passing it as `--config` overrides
 * oasdiff's ambient `.oasdiff.yaml` lookup and the `OASDIFF_CONFIG` variable,
 * either of which could otherwise narrow or silence the comparison.
 */
const EMPTY_OASDIFF_CONFIG = join(PACKAGE_ROOT, "quality", "oasdiff-empty.yaml");

type NamedSpec = { name: string; required?: boolean; type?: string };
type CliCommand = { name: string; flags?: NamedSpec[]; args?: NamedSpec[] };
type SdkContract = { properties: Record<string, unknown>; required?: string[] };

/**
 * Run oasdiff and classify the change between two OpenAPI specs.
 *
 * `oasdiff breaking --fail-on ERR` exits non-zero when the newer spec breaks
 * the older one, and prints each breaking change as a JSON array. A spawn
 * failure (the binary is absent) is an error, never an empty pass.
 */
function describeOasdiffFinding(finding: Record<string, unknown>): string {
  const operation = typeof finding.operation === "string" ? finding.operation : "?";
  const path = typeof finding.path === "string" ? finding.path : "";
  return `${finding.id} at ${operation} ${path}: ${finding.text}`.trim();
}

/** Format the values found beneath an `added` node. */
function formatAddition(path: string, value: unknown): string[] {
  const format = (item: unknown) =>
    `${path}: ${typeof item === "string" ? item : JSON.stringify(item)}`;
  if (Array.isArray(value)) return value.map(format);
  if (!isRecord(value)) return [format(value)];
  return Object.entries(value).flatMap(([kind, items]) => {
    const label = `${path}.${kind}`;
    return Array.isArray(items)
      ? items.map((item) => `${label}: ${typeof item === "string" ? item : JSON.stringify(item)}`)
      : [`${label}: ${typeof items === "string" ? items : JSON.stringify(items)}`];
  });
}

function collectAdditions(node: unknown, path = ""): string[] {
  if (Array.isArray(node)) return node.flatMap((item) => collectAdditions(item, path));
  if (!isRecord(node)) return [];
  return Object.entries(node).flatMap(([key, value]) => {
    const next = path ? `${path}.${key}` : key;
    return key === "added" ? formatAddition(next, value) : collectAdditions(value, next);
  });
}

/**
 * Run oasdiff and classify the change between two OpenAPI specs.
 *
 * `--fail-on ERR` exits 1 only when a level-3 (ERR) finding exists; level-2
 * (WARN) findings legitimately exit 0. The exit status is therefore checked
 * against the findings by severity, not against the raw finding count. A
 * missing or unknown level fails closed.
 *
 * Additive changes come from `diff --format json`, whose structured tree names
 * the added parameters and properties; the human-readable text diff includes
 * headers and separators and is not a change count.
 */
type OasdiffResult = { breaking: string[]; warnings: string[]; additive: string[]; error?: string };
const EMPTY_OASDIFF_RESULT: OasdiffResult = { breaking: [], warnings: [], additive: [] };

function oasdiffFailure(error: string): OasdiffResult {
  return { ...EMPTY_OASDIFF_RESULT, error };
}

function invokeOasdiff(args: string[], options: OasdiffOptions) {
  return spawnSync(options.command ?? "oasdiff", args, {
    encoding: "utf8" as const,
    cwd: options.root ?? process.cwd(),
    env: { ...process.env, ...options.env },
  });
}

function parseOasdiffBreaking(text: string): { value: unknown[] } | { error: string } {
  if (!text.startsWith("["))
    return { error: `oasdiff breaking produced no JSON array: ${text || "empty output"}` };
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? { value } : { error: "oasdiff breaking JSON is not an array" };
  } catch (error) {
    return { error: `oasdiff breaking JSON parse failed: ${(error as Error).message}` };
  }
}

function parseOasdiffFinding(
  finding: unknown,
  index: number,
): { level: number; description: string } | { error: string } {
  if (
    !isRecord(finding) ||
    typeof finding.id !== "string" ||
    !finding.id ||
    typeof finding.text !== "string"
  ) {
    return { error: `oasdiff breaking finding ${index} has no id and text` };
  }
  if (
    typeof finding.level !== "number" ||
    !Number.isInteger(finding.level) ||
    finding.level < 1 ||
    finding.level > 3
  ) {
    return {
      error: `oasdiff breaking finding ${index} has no level between 1 and 3; refusing to guess its severity`,
    };
  }
  return { level: finding.level, description: describeOasdiffFinding(finding) };
}

type OasdiffFindings = { breaking: string[]; warnings: string[]; error?: string };

function classifyOasdiffFindings(findings: unknown[]): OasdiffFindings {
  const classified: OasdiffFindings = { breaking: [], warnings: [] };
  for (const [index, finding] of findings.entries()) {
    const parsed = parseOasdiffFinding(finding, index);
    if ("error" in parsed) return { ...classified, error: parsed.error };
    if (parsed.level === 3) classified.breaking.push(parsed.description);
    else if (parsed.level === 2) classified.warnings.push(parsed.description);
  }
  return classified;
}

function oasdiffStatusError(status: number, breaking: string[]): string | undefined {
  if (status === 0 && breaking.length > 0)
    return `oasdiff exited 0 but reported ${breaking.length} ERR finding(s); the exit status and findings contradict each other`;
  if (status === 1 && breaking.length === 0)
    return "oasdiff exited 1 but reported no ERR findings; the exit status and findings contradict each other";
}

function parseOasdiffDiff(text: string): { tree?: unknown; error?: string } {
  if (!text) return { tree: null };
  try {
    const tree: unknown = JSON.parse(text);
    return tree !== null && !isRecord(tree)
      ? { error: "oasdiff diff JSON is not an object" }
      : { tree };
  } catch (error) {
    return { error: `oasdiff diff JSON parse failed: ${(error as Error).message}` };
  }
}

const OASDIFF_OPERATIONS = {
  breaking: {
    statuses: [0, 1],
    spawnFailure: "oasdiff command not found or failed to spawn",
    exitFailure: "unexpected oasdiff failure",
  },
  diff: {
    statuses: [0],
    spawnFailure: "oasdiff diff failed to spawn",
    exitFailure: "unexpected diff failure",
  },
};

function validateOasdiffInvocation(
  result: ReturnType<typeof invokeOasdiff>,
  operation: keyof typeof OASDIFF_OPERATIONS,
): { status: number } | { error: string } {
  const { statuses, spawnFailure, exitFailure } = OASDIFF_OPERATIONS[operation];
  if (result.error || result.status === null) {
    return { error: result.error?.message ?? spawnFailure };
  }
  if (statuses.includes(result.status)) return { status: result.status };
  return {
    error: `oasdiff ${operation} exited ${result.status}: ${result.stderr.trim() || exitFailure}`,
  };
}

function oasdiffAdditions(
  previous: string,
  current: string,
  options: OasdiffOptions,
): { additive?: string[]; error?: string } {
  const config = options.emptyConfig ?? EMPTY_OASDIFF_CONFIG;
  const result = invokeOasdiff(
    ["diff", "--format", "json", "--config", config, previous, current],
    options,
  );
  const invocation = validateOasdiffInvocation(result, "diff");
  if ("error" in invocation) return invocation;
  const parsed = parseOasdiffDiff(result.stdout.trim());
  if (parsed.error) return { error: parsed.error };
  return { additive: collectAdditions(parsed.tree) };
}

function breakingOasdiff(
  previous: string,
  current: string,
  options: OasdiffOptions,
): OasdiffFindings & { error?: string } {
  const config = options.emptyConfig ?? EMPTY_OASDIFF_CONFIG;
  const result = invokeOasdiff(
    ["breaking", "--fail-on", "ERR", "--format", "json", "--config", config, previous, current],
    options,
  );
  const invocation = validateOasdiffInvocation(result, "breaking");
  if ("error" in invocation) return { breaking: [], warnings: [], error: invocation.error };
  const parsed = parseOasdiffBreaking(result.stdout.trim());
  if ("error" in parsed) return { breaking: [], warnings: [], error: parsed.error };
  const findings = classifyOasdiffFindings(parsed.value);
  if (findings.error) return findings;
  const statusError = oasdiffStatusError(invocation.status, findings.breaking);
  return statusError ? { ...findings, error: statusError } : findings;
}

export function runOasdiff(
  previous: string,
  current: string,
  options: OasdiffOptions = {},
): OasdiffResult {
  const findings = breakingOasdiff(previous, current, options);
  if (findings.error) return oasdiffFailure(findings.error);
  const additive = oasdiffAdditions(previous, current, options);
  return additive.error
    ? oasdiffFailure(additive.error)
    : { ...findings, additive: additive.additive ?? [] };
}

/** Check OpenAPI contract compatibility. */
function missingOpenApiPath(root: string, path: string, label: string): Result[] | undefined {
  return existsSync(absPath(root, path))
    ? undefined
    : [{ ok: false, message: `${label} OpenAPI spec not found: ${path}` }];
}

function openApiResults(outcome: OasdiffResult, allowBreaking: boolean): Result[] {
  if (outcome.error) return [{ ok: false, message: `oasdiff error: ${outcome.error}` }];
  const warning = outcome.warnings.length
    ? [
        {
          ok: true,
          message: `OpenAPI: ${outcome.warnings.length} non-blocking warning(s): ${outcome.warnings.join("; ")}`,
        },
      ]
    : [];
  const breaking = outcome.breaking.length
    ? [
        {
          ok: allowBreaking,
          message: `OpenAPI: ${outcome.breaking.length} breaking change(s) detected${allowBreaking ? " (allowed)" : ""}: ${outcome.breaking.join("; ")}`,
        },
      ]
    : [{ ok: true, message: "OpenAPI: no breaking changes detected" }];
  const additive = outcome.additive.length
    ? [
        {
          ok: true,
          message: `OpenAPI: ${outcome.additive.length} additive change(s): ${outcome.additive.slice(0, 5).join("; ")}${outcome.additive.length > 5 ? "..." : ""}`,
        },
      ]
    : [{ ok: true, message: "OpenAPI: no additive changes detected" }];
  return [...warning, ...breaking, ...additive];
}

export function checkOpenApiCompat(
  previousPath: string,
  currentPath: string,
  allowBreaking = false,
  options: OasdiffOptions = {},
): Result[] {
  const root = options.root ?? process.cwd();
  const missingPrevious = missingOpenApiPath(root, previousPath, "Previous");
  if (missingPrevious) return missingPrevious;
  const missingCurrent = missingOpenApiPath(root, currentPath, "Current");
  if (missingCurrent) return missingCurrent;
  try {
    const outcome = runOasdiff(absPath(root, previousPath), absPath(root, currentPath), {
      ...options,
      root,
    });
    return openApiResults(outcome, allowBreaking);
  } catch (error) {
    return [{ ok: false, message: `OpenAPI check failed: ${(error as Error).message}` }];
  }
}

function parseNamedSpec(item: unknown, label: string): { spec?: NamedSpec; error?: string } {
  if (!isRecord(item) || typeof item.name !== "string" || !item.name)
    return { error: `${label} has no name` };
  if (item.required !== undefined && typeof item.required !== "boolean")
    return { error: `${label} required is not a boolean` };
  if (item.type !== undefined && typeof item.type !== "string")
    return { error: `${label} type is not a string` };
  return {
    spec: {
      name: item.name,
      required: item.required as boolean | undefined,
      type: item.type as string | undefined,
    },
  };
}

function parseCliItems(
  value: unknown,
  command: string,
  key: "flags" | "args",
  label: string,
): { items?: NamedSpec[]; error?: string } {
  if (value === undefined) return { items: [] };
  if (!Array.isArray(value))
    return { error: `${label} command "${command}" ${key} is not an array` };
  const parsed = value.map((item, index) =>
    parseNamedSpec(item, `${label} command "${command}" ${key}[${index}]`),
  );
  return parsed.some((entry) => entry.error)
    ? { error: parsed.find((entry) => entry.error)?.error }
    : { items: parsed.flatMap((entry) => (entry.spec ? [entry.spec] : [])) };
}

function parseCliCommand(
  raw: unknown,
  index: number,
  label: string,
): { command?: CliCommand; errors: string[] } {
  if (!isRecord(raw) || typeof raw.name !== "string" || !raw.name)
    return { errors: [`${label} command ${index} has no name`] };
  const flags = parseCliItems(raw.flags, raw.name, "flags", label);
  const args = parseCliItems(raw.args, raw.name, "args", label);
  const errors = [flags.error, args.error].filter((error): error is string => error !== undefined);
  return errors.length
    ? { errors }
    : { command: { name: raw.name, flags: flags.items, args: args.items }, errors };
}

function readCliContract(
  path: string,
  label: string,
): { commands?: CliCommand[]; errors: string[] } {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    return { errors: [`${label} is not valid JSON: ${(error as Error).message}`] };
  }
  if (!isRecord(value)) return { errors: [`${label} is not a JSON object`] };
  if (!Array.isArray(value.commands)) return { errors: [`${label} has no commands array`] };
  const parsed = value.commands.map((raw, index) => parseCliCommand(raw, index, label));
  const errors = parsed.flatMap((entry) => entry.errors);
  return errors.length
    ? { errors }
    : { commands: parsed.flatMap((entry) => (entry.command ? [entry.command] : [])), errors };
}

/** Check CLI command schema compatibility. */
function namedShape(items: NamedSpec[]): Map<string, NamedSpec> {
  return new Map(items.map((item) => [item.name, item]));
}

function changedCliTypes(previous: NamedSpec[], current: NamedSpec[]): string[] {
  const old = namedShape(previous);
  const next = namedShape(current);
  return [...old.values()]
    .filter(
      (item) =>
        item.type !== undefined && next.has(item.name) && next.get(item.name)?.type !== item.type,
    )
    .map((item) => `${item.name}: ${item.type} -> ${next.get(item.name)?.type ?? "unspecified"}`);
}

function requiredChanges(
  previous: NamedSpec[],
  current: NamedSpec[],
): { removed: string[]; added: string[] } {
  const old = namedShape(previous);
  const next = namedShape(current);
  return {
    removed: [...old.values()]
      .filter((item) => item.required && !next.has(item.name))
      .map((item) => item.name),
    added: [...next.values()]
      .filter((item) => item.required && old.get(item.name)?.required !== true)
      .map((item) => item.name),
  };
}

function compareCliCommand(previous: CliCommand, current: CliCommand): Result[] {
  const results: Result[] = [];
  for (const [kind, label] of [
    ["flags", "flag"],
    ["args", "arg"],
  ] as const) {
    const changes = requiredChanges(previous[kind] ?? [], current[kind] ?? []);
    if (changes.removed.length)
      results.push({
        ok: false,
        message: `CLI command "${previous.name}": removed required ${kind}: ${changes.removed.join(", ")}`,
      });
    if (changes.added.length)
      results.push({
        ok: false,
        message: `CLI command "${previous.name}": newly required ${kind}: ${changes.added.join(", ")}`,
      });
    const types = changedCliTypes(previous[kind] ?? [], current[kind] ?? []);
    if (types.length)
      results.push({
        ok: false,
        message: `CLI command "${previous.name}": changed ${label} types: ${types.join(", ")}`,
      });
  }
  return results;
}

function compareCliCommands(previous: CliCommand[], current: CliCommand[]): Result[] {
  const old = new Map(previous.map((command) => [command.name, command]));
  const next = new Map(current.map((command) => [command.name, command]));
  const removed = [...old.keys()].filter((name) => !next.has(name));
  const added = [...next.keys()].filter((name) => !old.has(name));
  const results = removed.length
    ? [{ ok: false, message: `CLI: removed commands: ${removed.join(", ")}` }]
    : [];
  for (const command of previous) {
    const replacement = next.get(command.name);
    if (replacement) results.push(...compareCliCommand(command, replacement));
  }
  if (added.length)
    results.push({ ok: true, message: `CLI: added commands (additive): ${added.join(", ")}` });
  return results.length ? results : [{ ok: true, message: "CLI: no breaking changes detected" }];
}

export function checkCliCompat(
  previousSchemaPath: string,
  currentSchemaPath: string,
  options: Pick<OasdiffOptions, "root"> = {},
): Result[] {
  const root = options.root ?? process.cwd();
  for (const [path, label] of [
    [previousSchemaPath, "Previous"],
    [currentSchemaPath, "Current"],
  ] as const) {
    if (!existsSync(absPath(root, path)))
      return [{ ok: false, message: `${label} CLI schema not found: ${path}` }];
  }
  const previous = readCliContract(absPath(root, previousSchemaPath), "previous CLI schema");
  const current = readCliContract(absPath(root, currentSchemaPath), "current CLI schema");
  const errors = [...previous.errors, ...current.errors];
  if (errors.length) return errors.map((message) => ({ ok: false, message: `CLI: ${message}` }));
  return compareCliCommands(previous.commands ?? [], current.commands ?? []);
}

function sdkPropertyError(name: string, schema: unknown, label: string): string | undefined {
  if (!isRecord(schema)) return `${label} property "${name}" is not a JSON object`;
  const type = schema.type;
  const validUnion =
    Array.isArray(type) && type.length > 0 && type.every((entry) => typeof entry === "string");
  if (type !== undefined && typeof type !== "string" && !validUnion)
    return `${label} property "${name}" type is not a string or string array`;
}

function sdkRequiredError(value: Record<string, unknown>, label: string): string | undefined {
  if (value.required === undefined) return;
  if (!Array.isArray(value.required)) return `${label} required is not an array`;
  if (value.required.some((entry) => typeof entry !== "string"))
    return `${label} required contains a non-string`;
}

function readSdkContract(
  path: string,
  label: string,
): { contract?: SdkContract; errors: string[] } {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    return { errors: [`${label} is not valid JSON: ${(error as Error).message}`] };
  }
  if (!isRecord(value)) return { errors: [`${label} is not a JSON object`] };
  if (!isRecord(value.properties)) return { errors: [`${label} has no properties object`] };
  const requiredError = sdkRequiredError(value, label);
  if (requiredError) return { errors: [requiredError] };
  for (const [name, schema] of Object.entries(value.properties)) {
    const error = sdkPropertyError(name, schema, label);
    if (error) return { errors: [error] };
  }
  return {
    contract: { properties: value.properties, required: value.required as string[] | undefined },
    errors: [],
  };
}

const schemaType = (schema: unknown): string | undefined => {
  if (!isRecord(schema)) return undefined;
  if (typeof schema.type === "string") return schema.type;
  if (
    Array.isArray(schema.type) &&
    schema.type.length > 0 &&
    schema.type.every((type) => typeof type === "string")
  ) {
    return [...schema.type].sort().join("|");
  }
  return undefined;
};

const changedSchemaTypes = (
  previous: Record<string, unknown>,
  current: Record<string, unknown>,
): string[] =>
  Object.entries(previous)
    .filter(([name, schema]) => {
      const type = schemaType(schema);
      return (
        type !== undefined && Object.hasOwn(current, name) && schemaType(current[name]) !== type
      );
    })
    .map(
      ([name, schema]) =>
        `${name}: ${schemaType(schema)} -> ${schemaType(current[name]) ?? "unspecified"}`,
    );

function compareSdkContracts(previous: SdkContract, current: SdkContract): Result[] {
  const results: Result[] = [];
  const oldRequired = new Set(previous.required ?? []);
  const newRequired = new Set(current.required ?? []);
  const oldProps = new Set(Object.keys(previous.properties));
  const newProps = new Set(Object.keys(current.properties));
  const removedRequired = [...oldRequired].filter(
    (field) => !newRequired.has(field) && !newProps.has(field),
  );
  const newlyRequired = [...newRequired].filter((field) => !oldRequired.has(field));
  const removedProps = [...oldProps].filter((field) => !newProps.has(field));
  const changedTypes = changedSchemaTypes(previous.properties, current.properties);
  const addedProps = [...newProps].filter((field) => !oldProps.has(field));
  if (removedRequired.length)
    results.push({
      ok: false,
      message: `SDK: removed required fields: ${removedRequired.join(", ")}`,
    });
  if (newlyRequired.length)
    results.push({
      ok: false,
      message: `SDK: newly required properties: ${newlyRequired.join(", ")}`,
    });
  if (removedProps.length)
    results.push({ ok: false, message: `SDK: removed properties: ${removedProps.join(", ")}` });
  if (changedTypes.length)
    results.push({ ok: false, message: `SDK: changed property types: ${changedTypes.join(", ")}` });
  if (addedProps.length)
    results.push({
      ok: true,
      message: `SDK: added properties (additive): ${addedProps.slice(0, 10).join(", ")}${addedProps.length > 10 ? "..." : ""}`,
    });
  return results.length ? results : [{ ok: true, message: "SDK: no breaking changes detected" }];
}

/** Check SDK schema compatibility. */
export function checkSdkCompat(
  previousSchemaPath: string,
  currentSchemaPath: string,
  options: Pick<OasdiffOptions, "root"> = {},
): Result[] {
  const root = options.root ?? process.cwd();
  const paths = [
    [previousSchemaPath, "Previous"],
    [currentSchemaPath, "Current"],
  ] as const;
  for (const [path, label] of paths) {
    if (!existsSync(absPath(root, path)))
      return [{ ok: false, message: `${label} SDK schema not found: ${path}` }];
  }
  const previous = readSdkContract(absPath(root, previousSchemaPath), "previous SDK schema");
  const current = readSdkContract(absPath(root, currentSchemaPath), "current SDK schema");
  const errors = [...previous.errors, ...current.errors];
  if (errors.length) return errors.map((message) => ({ ok: false, message: `SDK: ${message}` }));
  return compareSdkContracts(previous.contract!, current.contract!);
}

/**
 * Read and validate a consumer contract document.
 *
 * A missing file, malformed JSON, an unknown boundary, or a boundary without
 * both paths is an error: a config the runner cannot fully understand must not
 * silently check less than it was asked to.
 */
function parseContractBoundary(
  raw: unknown,
  boundary: "openapi" | "cli" | "sdk",
  path: string,
): { value?: { previous: string; current: string }; error?: string } {
  if (!isRecord(raw)) return { error: `contract config ${path} ${boundary} is not an object` };
  const extra = Object.keys(raw).filter((key) => key !== "previous" && key !== "current");
  if (extra.length)
    return { error: `contract config ${path} ${boundary} has unknown keys: ${extra.join(", ")}` };
  if (typeof raw.previous !== "string" || !raw.previous)
    return { error: `contract config ${path} ${boundary} has no previous path` };
  if (typeof raw.current !== "string" || !raw.current)
    return { error: `contract config ${path} ${boundary} has no current path` };
  return { value: { previous: raw.previous, current: raw.current } };
}

function contractRootError(value: unknown, path: string): { error: string } | undefined {
  if (!isRecord(value)) return { error: `contract config ${path} is not a JSON object` };
  if (value.schema_version !== 1)
    return { error: `contract config ${path} schema_version must be 1` };
  const allowed = new Set(["schema_version", "openapi", "cli", "sdk"]);
  const unknown = Object.keys(value).filter((key) => !allowed.has(key));
  return unknown.length
    ? { error: `contract config ${path} has unknown keys: ${unknown.join(", ")}` }
    : undefined;
}

function parseContractBoundaries(
  value: Record<string, unknown>,
  path: string,
): { config?: QualityContractConfig; error?: string } {
  const config: QualityContractConfig = { schema_version: 1 };
  for (const boundary of ["openapi", "cli", "sdk"] as const) {
    if (value[boundary] === undefined) continue;
    const parsed = parseContractBoundary(value[boundary], boundary, path);
    if (parsed.error || !parsed.value)
      return { error: parsed.error ?? `contract config ${path} ${boundary} is invalid` };
    config[boundary] = parsed.value;
  }
  return config.openapi || config.cli || config.sdk
    ? { config }
    : { error: `contract config ${path} declares no openapi, cli, or sdk boundary` };
}

export function readQualityContractConfig(path: string): {
  config?: QualityContractConfig;
  error?: string;
} {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    return { error: `contract config ${path} is unreadable: ${(error as Error).message}` };
  }
  const error = contractRootError(value, path);
  return error ?? parseContractBoundaries(value as Record<string, unknown>, path);
}

/**
 * Run every boundary a consumer contract document declares.
 *
 * Paths in the document resolve from `options.root`; a missing spec or schema
 * is a failed check, never a skipped one.
 */
export function checkQualityContracts(
  configPath: string,
  options: OasdiffOptions = {},
): { groups?: Array<[string, Result[]]>; error?: string } {
  const read = readQualityContractConfig(configPath);
  if (read.error || !read.config) return { error: read.error ?? "contract config is empty" };
  const config = read.config;
  const root = options.root ?? process.cwd();
  const groups: Array<[string, Result[]]> = [];
  if (config.openapi) {
    groups.push([
      "openapi",
      checkOpenApiCompat(config.openapi.previous, config.openapi.current, false, {
        ...options,
        root,
      }),
    ]);
  }
  if (config.cli) {
    groups.push(["cli", checkCliCompat(config.cli.previous, config.cli.current, { root })]);
  }
  if (config.sdk) {
    groups.push(["sdk", checkSdkCompat(config.sdk.previous, config.sdk.current, { root })]);
  }
  return { groups };
}
