// Real-behavior tests for the brainstorming visual companion server.
// Starts the bundled server in a temporary directory and exercises the
// HTTP/WebSocket gates end to end: unauthenticated rejection, token
// bootstrap, screen serving, event recording, origin checks, and stop.
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { pluginRoot, root } from "../src/layout";

const SCRIPTS = join(root, pluginRoot, "skills/brainstorming/scripts");
const SERVER = join(SCRIPTS, "server.cjs");
const START_SERVER = join(SCRIPTS, "start-server.sh");
const STOP_SERVER = join(SCRIPTS, "stop-server.sh");

type Started = {
  proc: Bun.Subprocess<"ignore", "pipe", "pipe">;
  port: number;
  token: string;
  sessionDir: string;
};

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "companion-test-"));
}

// Start the server with BRAINSTORM_DIR pointed at a fresh temp directory and
// resolve once the server-started JSON line names the bound port and token.
async function startServer(): Promise<Started> {
  const sessionDir = tempDir();
  const proc = Bun.spawn({
    cmd: [process.execPath, SERVER],
    env: {
      ...process.env,
      BRAINSTORM_DIR: sessionDir,
      BRAINSTORM_LIFECYCLE_CHECK_MS: "60000",
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const chunk = await Promise.race([
      reader.read(),
      new Promise<{ done: false; value?: undefined }>((resolve) =>
        setTimeout(() => resolve({ done: false }), 500),
      ),
    ]);
    if (chunk.value) buffer += decoder.decode(chunk.value, { stream: true });
    const line = buffer.split("\n").find((l) => l.includes('"server-started"'));
    if (line) {
      const info = JSON.parse(line) as {
        port: number;
        url: string;
      };
      const token = new URL(info.url).searchParams.get("key");
      if (!token) throw new Error("server-started URL carries no key");
      return { proc, port: info.port, token, sessionDir };
    }
    if (chunk.done) break;
  }
  proc.kill();
  rmSync(sessionDir, { recursive: true, force: true });
  throw new Error(`server did not start (exit ${await proc.exited})`);
}

describe("visual companion server", () => {
  let main: Started;

  beforeAll(async () => {
    main = await startServer();
  });

  afterAll(async () => {
    if (!main) return;
    main.proc.kill("SIGTERM");
    await main.proc.exited;
    rmSync(main.sessionDir, { recursive: true, force: true });
  });

  test("rejects HTTP requests without the session key", async () => {
    const res = await fetch(`http://127.0.0.1:${main.port}/`);
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("Session key required");
  });

  test("rejects WebSocket upgrades without the session key", async () => {
    let opened = false;
    const ws = new WebSocket(`ws://127.0.0.1:${main.port}/`);
    await new Promise<void>((resolve) => {
      ws.onopen = () => {
        opened = true;
        resolve();
      };
      ws.onerror = () => resolve();
      ws.onclose = () => resolve();
    });
    expect(opened).toBe(false);
    ws.close();
  });

  test("serves the token bootstrap page for a keyed URL", async () => {
    const res = await fetch(`http://127.0.0.1:${main.port}/?key=${main.token}`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("sessionStorage.setItem");
    expect(body).toContain(main.token);
  });

  test("serves a pushed screen to an authorized request", async () => {
    writeFileSync(
      join(main.sessionDir, "content", "layout.html"),
      "<h2>Which layout works better?</h2>",
    );
    let body = "";
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      await Bun.sleep(150);
      const res = await fetch(`http://127.0.0.1:${main.port}/`, {
        headers: {
          cookie: `rill-companion-${main.port}=${main.token}`,
        },
      });
      body = await res.text();
      if (body.includes("Which layout works better?")) break;
    }
    expect(body).toContain("Which layout works better?");
  });

  test("accepts an authorized WebSocket and records browser choices", async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${main.port}/?key=${main.token}`);
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("authorized WebSocket refused"));
    });
    ws.send(JSON.stringify({ type: "click", choice: "a", text: "Option A" }));
    const events = join(main.sessionDir, "state", "events");
    const deadline = Date.now() + 5_000;
    let recorded = "";
    while (Date.now() < deadline) {
      if (existsSync(events)) {
        recorded = readFileSync(events, "utf-8");
        if (recorded.includes('"choice":"a"')) break;
      }
      await Bun.sleep(100);
    }
    ws.close();
    expect(recorded).toContain('"choice":"a"');
    expect(recorded).toContain("Option A");
  });

  test("rejects a WebSocket upgrade with a cross-origin header", async () => {
    let response = "";
    const conn = await Bun.connect({
      hostname: "127.0.0.1",
      port: main.port,
      socket: {
        data(_socket, data) {
          response += new TextDecoder().decode(data);
        },
        close() {},
      },
    });
    conn.write(
      `GET /?key=${main.token} HTTP/1.1\r\n` +
        `Host: 127.0.0.1:${main.port}\r\n` +
        `Upgrade: websocket\r\n` +
        `Connection: Upgrade\r\n` +
        `Sec-WebSocket-Key: ${Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64")}\r\n` +
        `Sec-WebSocket-Version: 13\r\n` +
        `Origin: http://evil.example\r\n` +
        `\r\n`,
    );
    await Bun.sleep(500);
    conn.end();
    expect(response).not.toContain("101 Switching Protocols");
  });
});

test("stops cleanly on SIGTERM", async () => {
  const started = await startServer();
  try {
    started.proc.kill("SIGTERM");
    await started.proc.exited;
    expect(started.proc.signalCode).toBe("SIGTERM");
  } finally {
    rmSync(started.sessionDir, { recursive: true, force: true });
  }
});

describe("start-server.sh gates", () => {
  test("refuses a non-loopback bind without --allow-remote", async () => {
    const project = tempDir();
    const proc = Bun.spawn({
      cmd: ["bash", START_SERVER, "--project-dir", project, "--host", "0.0.0.0"],
      stdout: "pipe",
      stderr: "pipe",
    });
    const stdout = await new Response(proc.stdout).text();
    await proc.exited;
    rmSync(project, { recursive: true, force: true });
    const payload = JSON.parse(stdout.trim().split("\n").pop() ?? "{}") as {
      error?: string;
    };
    expect(payload.error).toContain("--allow-remote");
  });

  test("runs the server under Bun and stops it safely", async () => {
    const project = tempDir();
    try {
      const proc = Bun.spawn({
        cmd: ["bash", START_SERVER, "--project-dir", project, "--idle-timeout-minutes", "5"],
        stdout: "pipe",
        stderr: "pipe",
      });
      const stdout = await new Response(proc.stdout).text();
      await proc.exited;
      const payload = JSON.parse(stdout.trim().split("\n").pop() ?? "{}") as {
        url?: string;
        screen_dir?: string;
        state_dir?: string;
        error?: string;
      };
      expect(payload.error).toBeUndefined();
      expect(payload.url).toContain("?key=");
      expect(payload.screen_dir).toContain(join(".rill", "brainstorm"));

      const url = new URL(payload.url!);
      const noKey = await fetch(`http://127.0.0.1:${url.port}/`);
      expect(noKey.status).toBe(403);
      const keyed = await fetch(payload.url!);
      expect(keyed.status).toBe(200);

      const sessionDir = join(payload.screen_dir!, "..");
      const stop = Bun.spawn({
        cmd: ["bash", STOP_SERVER, sessionDir],
        stdout: "pipe",
      });
      const stopOut = await new Response(stop.stdout).text();
      await stop.exited;
      expect(stopOut).toContain('"status": "stopped"');
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});
