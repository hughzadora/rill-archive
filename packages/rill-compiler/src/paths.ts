import { realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

export const README = "README.md";

export function localFile(root: string, reference: string): string {
  const base = realpathSync(root);
  const file = realpathSync(resolve(base, reference));
  const path = relative(base, file);
  if (!path || isAbsolute(path) || path === ".." || path.startsWith(`..${sep}`)) {
    throw new Error("must resolve to a file inside the project root");
  }
  if (!statSync(file).isFile()) throw new Error("must be a regular file");
  if (path === README) throw new Error("must not reference the generated README.md");
  return file;
}
