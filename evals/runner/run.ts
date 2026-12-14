import { Readable } from "node:stream";
import { spawn } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const BWRAP = "/usr/bin/bwrap";
const HOST_ENV = { PATH: "/usr/bin:/bin", LC_ALL: "C" };
const FIXTURES = {
  success: {
    script:
      'printf "ok\\n" > result.txt; printf "secret=%s\\n ambient=%s\\n" "$REPORT_SECRET" "${AMBIENT_SECRET-unset}"',
    outputs: ["result.txt"],
  },
  failure: {
    script:
      'printf "secret=%s\\n" "$REPORT_SECRET"; printf "failure=%s\\n" "$REPORT_SECRET" >&2; exit 7',
    outputs: [],
  },
  failureOne: { script: 'printf "one\\n"; exit 1', outputs: [] },
  unexpected: {
    script: 'printf "ok\\n" > result.txt; printf "extra\\n" > extra.txt',
    outputs: ["result.txt"],
  },
  contaminatingFailure: { script: 'printf "extra\\n" > extra.txt; exit 7', outputs: [] },
  directory: { script: "mkdir empty", outputs: [] },
  symlink: {
    script: 'printf "ok\\n" > result.txt; ln -s /etc/passwd linked.txt',
    outputs: ["result.txt", "linked.txt"],
  },
} as const;

type Fixture = keyof typeof FIXTURES;
type Input = { fixture: Fixture; secrets?: string[] };
type Report = {
  status: "passed" | "fixture_failed" | "contaminated" | "sandbox_failed";
  exitStatus: number | null;
  artifacts: string[];
  stdout: string;
  stderr: string;
  diagnostics: string[];
};
type SandboxResult = {
  status: number | null;
  error?: Error;
  stdout: string;
  stderr: string;
  childStatus: number | null;
  launched: boolean;
};

function redact(value: string, secrets: string[]): string {
  return secrets
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .reduce((text, secret) => text.split(secret).join("[REDACTED]"), value);
}

function parseInput(value: unknown): Input {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("input must be an object");
  const input = value as Record<string, unknown>;
  if (!(typeof input.fixture === "string" && Object.hasOwn(FIXTURES, input.fixture)))
    throw new Error("fixture must name a supported fixture");
  if (
    input.secrets !== undefined &&
    (!Array.isArray(input.secrets) || !input.secrets.every((secret) => typeof secret === "string"))
  )
    throw new Error("secrets must be an array of strings");
  return { fixture: input.fixture as Fixture, secrets: input.secrets as string[] | undefined };
}

function args(
  workspace: string,
  command: string[],
  extraEnv: Record<string, string> = {},
): string[] {
  return [
    "--json-status-fd",
    "3",
    "--unshare-all",
    "--die-with-parent",
    "--ro-bind",
    "/usr",
    "/usr",
    "--ro-bind",
    "/bin",
    "/bin",
    "--ro-bind",
    "/lib",
    "/lib",
    "--ro-bind-try",
    "/lib64",
    "/lib64",
    "--proc",
    "/proc",
    "--dev",
    "/dev",
    "--tmpfs",
    "/tmp",
    "--bind",
    workspace,
    "/workspace",
    "--chdir",
    "/workspace",
    "--clearenv",
    "--setenv",
    "PATH",
    "/usr/bin:/bin",
    "--setenv",
    "HOME",
    "/nonexistent",
    "--setenv",
    "LANG",
    "C",
    ...Object.entries(extraEnv).flatMap(([name, value]) => ["--setenv", name, value]),
    ...command,
  ];
}

function parseStatus(text: string) {
  let launched = false;
  let childStatus: number | null = null;
  for (const line of text.trimEnd().split("\n")) {
    const event = JSON.parse(line) as Record<string, unknown>;
    if (typeof event["child-pid"] === "number") launched = true;
    if (typeof event["exit-code"] === "number") childStatus = event["exit-code"];
  }
  return { launched, childStatus };
}

async function collect(stream: Readable | null) {
  if (!stream) throw new Error("Missing Bubblewrap pipe");
  let text = "";
  for await (const chunk of stream.setEncoding("utf8")) text += chunk;
  return text;
}

async function runSandbox(
  binary: string,
  workspace: string,
  command: string[],
  extraEnv: Record<string, string> = {},
): Promise<SandboxResult> {
  const child = spawn(binary, args(workspace, command, extraEnv), {
    cwd: "/",
    env: HOST_ENV,
    stdio: ["ignore", "pipe", "pipe", "pipe"],
  });
  const exit = new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  // 子进程退出和状态管道读完没有先后保证，必须等四者都结束。
  const events = child.stdio[3];
  try {
    const [status, stdout, stderr, text] = await Promise.all([
      exit,
      collect(child.stdout),
      collect(child.stderr),
      collect(events instanceof Readable ? events : null),
    ]);
    try {
      return { status, stdout, stderr, ...parseStatus(text) };
    } catch {
      return {
        status,
        stdout,
        stderr,
        error: new Error(stderr || "Invalid Bubblewrap status"),
        launched: false,
        childStatus: null,
      };
    }
  } catch (error) {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
      await Promise.allSettled([exit]);
    }
    return {
      status: null,
      stdout: "",
      stderr: "",
      error: error as Error,
      launched: false,
      childStatus: null,
    };
  }
}

function inspect(workspace: string, expected: readonly string[]) {
  const artifacts: string[] = [];
  const errors: string[] = [];
  try {
    for (const entry of readdirSync(workspace, { withFileTypes: true })) {
      const info = lstatSync(join(workspace, entry.name));
      artifacts.push(entry.name);
      if (info.isSymbolicLink()) errors.push(`symlink rejected: ${entry.name}`);
      else if (info.isDirectory() || !info.isFile() || !expected.includes(entry.name))
        errors.push(`unexpected artifact: ${entry.name}`);
    }
  } catch (error) {
    errors.push(`workspace scan failed: ${String(error)}`);
  }
  for (const name of expected)
    if (!artifacts.includes(name)) errors.push(`missing output: ${name}`);
  return { artifacts, errors };
}

function serialize(report: Report, secrets: string[]): string {
  return JSON.stringify({
    ...report,
    artifacts: report.artifacts.map((value) => redact(value, secrets)),
    stdout: redact(report.stdout, secrets),
    stderr: redact(report.stderr, secrets),
    diagnostics: report.diagnostics.map((value) => redact(value, secrets)),
  });
}

function secretsFrom(value: unknown): string[] {
  if (
    !value ||
    typeof value !== "object" ||
    !Array.isArray((value as Record<string, unknown>).secrets)
  )
    return [];
  return ((value as Record<string, unknown>).secrets as unknown[]).filter(
    (secret): secret is string => typeof secret === "string",
  );
}

function failed(message: string, secrets: string[], exitCode: number) {
  const report: Report = {
    status: "sandbox_failed",
    exitStatus: null,
    artifacts: [],
    stdout: "",
    stderr: "",
    diagnostics: [message],
  };
  return { output: serialize(report, secrets), exitCode };
}

export async function evaluate(
  rawInput: unknown,
  binary = BWRAP,
): Promise<{ output: string; exitCode: number }> {
  const secrets = secretsFrom(rawInput);
  let input: Input;
  try {
    input = parseInput(rawInput);
  } catch (error) {
    return failed(String(error), secrets, 2);
  }
  if (process.env.AMBIENT_SECRET) secrets.push(process.env.AMBIENT_SECRET);
  const parent = mkdtempSync(join(tmpdir(), "rill-eval-"));
  const workspace = join(parent, "workspace");
  mkdirSync(workspace);
  const sentinel = join(parent, "host-sentinel");
  writeFileSync(sentinel, "host-only");
  const report: Report = {
    status: "sandbox_failed",
    exitStatus: null,
    artifacts: [],
    stdout: "",
    stderr: "",
    diagnostics: [],
  };
  try {
    await execute(report, FIXTURES[input.fixture], input, workspace, sentinel, binary);
  } catch (error) {
    report.diagnostics.push(`sandbox setup failed: ${String(error)}`);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
  const exitCode =
    report.exitStatus !== null && report.exitStatus !== 0
      ? report.exitStatus
      : report.status === "passed"
        ? 0
        : report.status === "fixture_failed"
          ? (report.exitStatus ?? 1)
          : 1;
  return { output: serialize(report, secrets), exitCode };
}

async function execute(
  report: Report,
  fixture: (typeof FIXTURES)[Fixture],
  input: Input,
  workspace: string,
  sentinel: string,
  binary: string,
) {
  const probe = await runSandbox(binary, workspace, ["/bin/sh", "-c", probeScript], {
    OUTSIDE_SENTINEL: sentinel,
  });
  if (!sandboxReady(probe, report)) return;
  const result = await runSandbox(binary, workspace, ["/bin/sh", "-c", fixture.script], {
    REPORT_SECRET: input.secrets?.[0] ?? "",
  });
  record(report, fixture, workspace, result);
}

const probeScript = `
test -w /workspace || exit 1
test ! -e "$OUTSIDE_SENTINEL" || exit 1
test -z "\${AMBIENT_SECRET+x}" || exit 1
grep -qE ' /usr [^ ]*ro,' /proc/self/mountinfo || exit 1
grep -qE ' /bin [^ ]*ro,' /proc/self/mountinfo || exit 1
grep -qE ' /lib [^ ]*ro,' /proc/self/mountinfo || exit 1
if grep -qE ' /lib64 ' /proc/self/mountinfo; then grep -qE ' /lib64 [^ ]*ro,' /proc/self/mountinfo || exit 1; fi
while IFS= read -r line; do
  set -- $line
  mount=$5
  options=$6
  shift 6
  while [ "$1" != "-" ]; do shift; done
  shift
  filesystem=$1
  case ",$options," in
    *,rw,*)
      case "$mount:$filesystem" in
        /:tmpfs|/proc:proc|/dev:tmpfs|/dev/null:devtmpfs|/dev/zero:devtmpfs|/dev/full:devtmpfs|/dev/random:devtmpfs|/dev/urandom:devtmpfs|/dev/tty:devtmpfs|/dev/pts:devpts|/tmp:tmpfs) ;;
        /workspace:*) ;;
        *) exit 1 ;;
      esac
      ;;
  esac
done < /proc/self/mountinfo
`;

function sandboxReady(result: SandboxResult, report: Report): boolean {
  if (!result.error && result.launched && result.childStatus === 0) return true;
  report.diagnostics.push(
    `sandbox probe failed: ${result.error ?? (result.stderr || `exit ${result.status}/${result.childStatus}`)}`,
  );
  return false;
}

function record(
  report: Report,
  fixture: (typeof FIXTURES)[Fixture],
  workspace: string,
  result: SandboxResult,
) {
  if (result.error || !result.launched || result.childStatus === null) {
    report.diagnostics.push(
      `sandbox launch failed: ${result.error ?? (result.stderr || `exit ${result.status}`)}`,
    );
    return;
  }
  report.exitStatus = result.childStatus;
  report.stdout = result.stdout;
  report.stderr = result.stderr;
  const scan = inspect(workspace, fixture.outputs);
  report.artifacts = scan.artifacts;
  report.diagnostics.push(...scan.errors);
  report.status = scan.errors.length
    ? "contaminated"
    : result.childStatus === 0
      ? "passed"
      : "fixture_failed";
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 3) throw new Error("usage: bun evals/runner/run.ts <input.json>");
    const result = await evaluate(
      JSON.parse(await Bun.file(resolve(process.argv[2]!)).text()) as unknown,
    );
    process.stdout.write(`${result.output}\n`);
    process.exitCode = result.exitCode;
  } catch {
    process.stdout.write(
      `${JSON.stringify({ status: "sandbox_failed", exitStatus: null, artifacts: [], stdout: "", stderr: "", diagnostics: ["input could not be read or parsed"] })}\n`,
    );
    process.exitCode = 2;
  }
}
