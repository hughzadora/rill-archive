import { expect, test } from "bun:test";
import { z } from "zod";
import { mandatoryTools, ToolchainSchema } from "@rill/standard";
import { APP_SCHEMA } from "../../../src/index";
import { app, contractVersion, prefix } from "../src/app";

const { appCode, displayName, description, features } = APP_SCHEMA;
async function get(path: string, status = 200) {
  const response = await app.request(prefix + path);
  expect(response.status).toBe(status);
  expect(response.headers.get("content-type")).toContain("application/json");
  return JSON.parse(await response.text());
}

test("OpenAPI server and relative paths resolve to the live routes", async () => {
  const doc = await get("/openapi.json");
  if (!features.api) throw new Error("API disabled");
  expect(prefix).toBe(features.api.prefix);
  expect(doc.servers).toEqual([{ url: prefix }]);
  expect(doc.openapi).toBe("3.1.0");
  expect(doc.info).toEqual({ title: displayName, description, version: contractVersion });
  expect(Object.keys(doc.paths).sort()).toEqual(["/health", "/metadata", "/ready"]);
  for (const path of Object.keys(doc.paths)) {
    const body = await get(path);
    expect("400" in doc.paths[path].get.responses).toBe(path === "/metadata");
    const schema = doc.paths[path].get.responses[200].content["application/json"].schema;
    expect(schema.additionalProperties).toBe(false);
    expect(Object.keys(body).sort()).toEqual(schema.required.sort());
    for (const [key, value] of Object.entries(body))
      expect(schema.properties[key].enum).toEqual([value]);
    expect((await app.request(path)).status).toBe(404);
  }
  expect(await get("/health")).toEqual({ status: "ok" });
  expect(await get("/ready")).toEqual({ status: "ready" });
  expect(await get("/missing", 404)).toEqual({ error: "not_found" });
});

test("metadata only exposes the Standard baseline on explicit request", async () => {
  expect(ToolchainSchema.shape.tools).toBeInstanceOf(z.ZodArray);
  expect(await get("/metadata")).toEqual({ appCode, displayName, description });
  const operation = (await get("/openapi.json")).paths["/metadata"].get;
  expect(operation.parameters).toEqual([
    { name: "include", in: "query", required: false, schema: { type: "string", enum: ["tools"] } },
  ]);
  expect(await get("/metadata?include=tools")).toEqual({
    appCode,
    displayName,
    description,
    mandatoryTools: [...mandatoryTools],
  });
  const schema = operation.responses[200].content["application/json"].schema;
  expect(schema.properties.mandatoryTools.items).toEqual({ type: "string", minLength: 1 });
  for (const invalid of ["include=dependencies", "include=tools&include=tools", "private=true"]) {
    const result = await get(`/metadata?${invalid}`, 400);
    expect(result).toEqual({ error: "invalid_request" });
    expect(
      operation.responses[400].content["application/json"].schema.properties.error.enum,
    ).toContain(result.error);
  }
});

test("Bun entry point serves discovery on loopback", async () => {
  const child = Bun.spawn([process.execPath, "src/server.ts"], {
    cwd: import.meta.dir + "/..",
    env: { PORT: "0" },
    stdout: "pipe",
  });
  try {
    const { value } = await child.stdout.getReader().read();
    const url = new URL(new TextDecoder().decode(value).trim());
    expect(url.hostname).toBe("127.0.0.1");
    expect(url.pathname).toBe(`${prefix}/openapi.json`);
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    expect(response.status).toBe(200);
    expect(JSON.parse(await response.text()).info.version).toBe(contractVersion);
  } finally {
    child.kill();
    await child.exited;
  }
});
