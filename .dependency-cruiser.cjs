module.exports = {
  forbidden: [
    {
      name: "no-circular-dependencies",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "no-production-imports-from-tests-or-scripts",
      severity: "error",
      from: { path: "^(|(?:packages|apps)/[^/]+/)(src|bin)/" },
      to: { path: "^(|(?:packages|apps)/[^/]+/)(test|scripts)/" },
    },
    {
      name: "no-private-compiler-package-imports",
      severity: "error",
      from: { pathNot: "^packages/rill-compiler/" },
      to: {
        path: "^packages/rill-compiler/(src|bin|quality)/",
        dependencyTypes: ["local", "aliased-tsconfig", "aliased-subpath-import"],
      },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: { exportsFields: ["exports"] },
  },
};
