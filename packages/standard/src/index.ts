import { z } from "zod";

export const mandatoryTools = Object.freeze([
  "bun",
  "uv",
  "just",
  "turbo",
  "dependency-cruiser",
  "knip",
  "semgrep",
  "lefthook",
  "commitlint",
  "rumdl",
  "typos",
  "tombi",
  "tsrs",
  "oxlint",
  "oxfmt",
  "gitleaks",
  "shellcheck",
  "editorconfig-checker",
] as const);

export const ToolchainSchema = z
  .strictObject({
    tools: z.array(z.string().trim().min(1)),
    compiledDistribution: z.boolean(),
    pythonSource: z.boolean(),
  })
  .superRefine(({ tools, compiledDistribution, pythonSource }, ctx) => {
    const required: string[] = [...mandatoryTools];
    if (compiledDistribution) required.push("tsdown");
    if (pythonSource) required.push("ruff");
    for (const name of required) {
      if (!tools.includes(name))
        ctx.addIssue({ code: "custom", path: ["tools"], message: `Missing ${name}` });
    }
  });
export type Toolchain = z.infer<typeof ToolchainSchema>;

const text = z
  .string()
  .trim()
  .min(1)
  .regex(/^[^\p{Cc}]+$/u);
const slug = text.regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
const disabled = z.literal(false);
const path = text.regex(/^[a-zA-Z0-9_~-][a-zA-Z0-9._~-]*(?:\/[a-zA-Z0-9_~-][a-zA-Z0-9._~-]*)*$/);
const features = z.strictObject({
  web: z.boolean(),
  api: z.union([disabled, z.strictObject({ prefix: text.regex(/^(?:\/[a-zA-Z0-9_-]+)+$/) })]),
  storage: z.union([disabled, z.strictObject({ prefix: slug })]),
  pagination: z.union([disabled, z.strictObject({ pageSize: z.int().positive() })]),
  cli: z.union([
    disabled,
    z.strictObject({
      binaries: z
        .array(slug)
        .min(1)
        .refine((names) => new Set(names).size === names.length),
    }),
  ]),
  claudePlugin: z.union([disabled, z.strictObject({ marketplace: slug, category: slug })]),
  compiler: z.boolean(),
  standard: z.boolean(),
});

const appMeta = z.strictObject({ displayName: text, appCode: slug, features });
const stringMap = z.record(z.string(), z.string());
const rootPackage = z.strictObject({
  name: text,
  private: z.literal(true),
  description: text,
  appMeta,
  type: z.enum(["module", "commonjs"]).optional(),
  packageManager: text.optional(),
  workspaces: z.array(text).optional(),
  scripts: stringMap.optional(),
  dependencies: stringMap.optional(),
  devDependencies: stringMap.optional(),
  engines: stringMap.optional(),
  license: text.optional(),
});

type Immutable<T> = { readonly [K in keyof T]: Immutable<T[K]> };
export type AppMeta = Immutable<z.infer<typeof appMeta>>;
export type AppSchema = AppMeta & { readonly description: z.infer<typeof text> };

function immutable<T extends object>(value: T): Immutable<T> {
  for (const item of Object.values(value)) {
    if (item && typeof item === "object") immutable(item);
  }
  return Object.freeze(value);
}

function queryInteger(fallback: number) {
  return z
    .union([
      z
        .string()
        .regex(/^[1-9]\d*$/)
        .transform(Number),
      z.number(),
    ])
    .pipe(z.int().positive())
    .default(fallback);
}

const agent = z.strictObject({
  name: text.regex(/^(?:@[a-z0-9_.-]+\/)?[a-z0-9][a-z0-9_.-]*$/),
  version: text.regex(/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/),
});

export function createStandard(input: unknown) {
  const { description, appMeta } = rootPackage.parse(input);
  const APP_SCHEMA: AppSchema = immutable({ description, ...appMeta });
  const { api, storage, pagination } = APP_SCHEMA.features;
  return Object.freeze({
    APP_SCHEMA,
    ...(storage && { getStorageKey: (key: string) => `${storage.prefix}:${text.parse(key)}` }),
    ...(api && {
      getApiPath: (route: string) => `${api.prefix}/${path.parse(route)}`,
      getUserAgent: (unit: z.infer<typeof agent>) => {
        const { name, version } = agent.parse(unit);
        return `${name.replace(/^@/, "").replace("/", "-")}/${version}`;
      },
    }),
    ...(pagination && {
      PaginationQuerySchema: z.strictObject({
        page: queryInteger(1),
        pageSize: queryInteger(pagination.pageSize),
      }),
    }),
  });
}
