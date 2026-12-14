export type ProjectInput = {
  schema_version: 3;
  source: string;
  repository: string;
  version_source: string;
  badges?: {
    version?: true;
    release?: true;
    license?: { spdx: string; path: string };
    workflow?: string;
  };
};

export type Diagnostic = {
  code: string;
  severity: "error" | "warning";
  path?: string;
  message: string;
};

export type OutputFile = { path: "README.md"; template: "readme"; content: string };
