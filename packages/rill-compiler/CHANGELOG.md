# Changelog

## 0.8.1 (candidate)

- Enforce custom Semgrep rules even on annotated lines and scan `.mts` and
  `.cts` sources.

## 0.8.0 (2026-12-14)

### ⚠ BREAKING CHANGES

- **compiler:** build READMEs from authored Markdown

### Features

- **compiler:** build READMEs from authored Markdown ([35fd4cc](https://github.com/hughzadora/rill/commit/35fd4cc133c30eef1e95a04d0f5d28f3487e03c9))
- **compiler:** define the compiler and quality package boundary ([36d0669](https://github.com/hughzadora/rill/commit/36d0669a8c47f9ed9000004e7b43921e15a7d59e))

### Bug Fixes

- **compiler:** enforce the package boundary through aliases ([a5e209a](https://github.com/hughzadora/rill/commit/a5e209a1da0ebeb1ce3132f874a3c6a1005e24b6))
- **compiler:** reject trailing whitespace in metadata ([a9600d2](https://github.com/hughzadora/rill/commit/a9600d28846681066e78c52701ab553a72805d23))
