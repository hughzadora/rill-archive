import { app, prefix } from "./app";

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(Bun.env.PORT ?? 3000),
  fetch: app.fetch,
});
console.log(new URL(`${prefix}/openapi.json`, server.url).href);
