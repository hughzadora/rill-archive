import { resolve } from "node:path";
import { readProject } from "./manifest";

const { standard, release } = readProject(resolve(import.meta.dir, ".."));
export const { APP_SCHEMA, getApiPath } = standard;

type Unit = Parameters<typeof release>[0];
export function getVersion(unit: Unit) {
  return release(unit).version;
}
export function getUserAgent(unit: Unit) {
  if (!standard.getUserAgent) throw new Error("API disabled");
  return standard.getUserAgent(release(unit));
}
