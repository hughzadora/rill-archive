import type { Badge, Diagnostic, OperatingSystem, PlatformKey, ProjectInput } from "./types";
import type { Facts } from "./facts";

export type RenderedBadge = {
  src: string;
  href: string;
  alt: string;
};

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function encodeShield(value: string): string {
  return encodeURIComponent(
    value.trim().replace(/_/g, "__").replace(/ /g, "_").replace(/-/g, "--"),
  );
}

function badgeUrl(label: string, value: string): string {
  return `https://img.shields.io/badge/${encodeShield(label)}-${encodeShield(value)}-blue`;
}

const PLATFORM_LABELS: Record<PlatformKey, string> = {
  "claude-code": "Claude Code",
  omp: "OMP",
  "codex-catalog": "Codex catalog",
};

const OS_LABELS: Record<OperatingSystem, string> = {
  macos: "macOS",
  linux: "Linux",
  windows: "Windows",
};

function isOutdatedWorkflowAlt(badge: Badge): boolean {
  return (
    badge.kind === "workflow" &&
    !!badge.alt &&
    /^Release workflow \(manual dispatch available\) status(?: for [A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)?$/.test(
      badge.alt,
    )
  );
}

function derivedAlt(badge: Badge, input: ProjectInput, facts: Facts): string {
  const descriptions: Record<Badge["kind"], () => string> = {
    version: () => `Version ${facts.version} from the declared version source`,
    license: () => `License ${input.sections.license.spdx}`,
    workflow: () => `Release workflow status for ${input.identity.repository}`,
    release: () =>
      `GitHub Release for declared version ${facts.version}; the image shows the latest release; not an npm publication claim`,
    platform: () =>
      `Declared platforms: ${(badge.platforms ?? []).map((key) => PLATFORM_LABELS[key]).join(", ")}`,
    os: () => `Operating systems: ${(badge.os ?? []).map((key) => OS_LABELS[key]).join(", ")}`,
  };
  return descriptions[badge.kind]();
}

function altFor(
  badge: Badge,
  input: ProjectInput,
  facts: Facts,
  diagnostics: Diagnostic[],
): string {
  if (isOutdatedWorkflowAlt(badge)) {
    diagnostics.push({
      code: "badge-workflow-alt-outdated",
      severity: "warning",
      path: "identity.badges",
      message:
        "manual dispatch support is not established by the workflow badge; rendered derived accessible text instead",
    });
    return `Release workflow status for ${input.identity.repository}`;
  }
  return badge.alt ?? derivedAlt(badge, input, facts);
}

const BADGE_ORDER: Record<Badge["kind"], number> = {
  version: 0,
  license: 1,
  workflow: 2,
  release: 3,
  platform: 4,
  os: 5,
};

function badgeError(code: string, message: string, diagnostics: Diagnostic[]): void {
  diagnostics.push({ code, severity: "error", path: "identity.badges", message });
}

function shieldBadge(
  badge: Badge,
  label: string,
  value: string,
  href: string,
  input: ProjectInput,
  facts: Facts,
  diagnostics: Diagnostic[],
): RenderedBadge {
  return { src: badgeUrl(label, value), href, alt: altFor(badge, input, facts, diagnostics) };
}

function releaseBadge(
  badge: Badge,
  input: ProjectInput,
  facts: Facts,
  diagnostics: Diagnostic[],
): RenderedBadge {
  const repo = input.identity.repository;
  const image = new URL(`https://img.shields.io/github/v/release/${repo}`);
  image.searchParams.set("label", badge.label ?? "GitHub release");
  return {
    src: image.toString(),
    href: `https://github.com/${repo}/releases/tag/v${facts.version}`,
    alt: altFor(badge, input, facts, diagnostics),
  };
}

function workflowBadge(
  badge: Badge,
  input: ProjectInput,
  facts: Facts,
  diagnostics: Diagnostic[],
): RenderedBadge | undefined {
  if (!badge.workflow) {
    badgeError(
      "badge-workflow-missing",
      "a workflow badge needs a workflow file name",
      diagnostics,
    );
    return;
  }
  const repo = input.identity.repository;
  const image = new URL(
    `https://img.shields.io/github/actions/workflow/status/${repo}/${badge.workflow}`,
  );
  image.searchParams.set("label", badge.label ?? "release workflow");
  return {
    src: image.toString(),
    href: `https://github.com/${repo}/actions/workflows/${badge.workflow}`,
    alt: altFor(badge, input, facts, diagnostics),
  };
}

function invalidBadge(code: string, message: string, diagnostics: Diagnostic[]): undefined {
  badgeError(code, message, diagnostics);
}

function platformBadge(
  badge: Badge,
  input: ProjectInput,
  facts: Facts,
  diagnostics: Diagnostic[],
): RenderedBadge | undefined {
  if (!badge.platforms?.length)
    return invalidBadge(
      "badge-platform-missing",
      "a platform badge needs at least one supported platform",
      diagnostics,
    );
  return shieldBadge(
    badge,
    badge.label ?? "platform",
    badge.platforms.map((key) => PLATFORM_LABELS[key]).join(" | "),
    "#getting-started",
    input,
    facts,
    diagnostics,
  );
}

function osBadge(
  badge: Badge,
  input: ProjectInput,
  facts: Facts,
  diagnostics: Diagnostic[],
): RenderedBadge | undefined {
  if (!badge.os?.length)
    return invalidBadge(
      "badge-os-missing",
      "an operating-system badge needs at least one supported operating system",
      diagnostics,
    );
  return shieldBadge(
    badge,
    badge.label ?? "OS",
    badge.os.map((key) => OS_LABELS[key]).join(" | "),
    "#getting-started",
    input,
    facts,
    diagnostics,
  );
}

function staticBadge(
  badge: Badge,
  input: ProjectInput,
  facts: Facts,
  diagnostics: Diagnostic[],
): RenderedBadge | undefined {
  const variants: Partial<Record<Badge["kind"], () => RenderedBadge | undefined>> = {
    version: () =>
      shieldBadge(
        badge,
        badge.label ?? "version",
        facts.version,
        `https://github.com/${input.identity.repository}/releases`,
        input,
        facts,
        diagnostics,
      ),
    license: () =>
      shieldBadge(
        badge,
        badge.label ?? "license",
        input.sections.license.spdx,
        input.sections.license.path,
        input,
        facts,
        diagnostics,
      ),
    platform: () => platformBadge(badge, input, facts, diagnostics),
    os: () => osBadge(badge, input, facts, diagnostics),
  };
  return variants[badge.kind]?.();
}

function renderBadge(
  badge: Badge,
  input: ProjectInput,
  facts: Facts,
  diagnostics: Diagnostic[],
): RenderedBadge | undefined {
  const variants: Partial<Record<Badge["kind"], () => RenderedBadge | undefined>> = {
    version: () => staticBadge(badge, input, facts, diagnostics),
    license: () => staticBadge(badge, input, facts, diagnostics),
    platform: () => staticBadge(badge, input, facts, diagnostics),
    os: () => staticBadge(badge, input, facts, diagnostics),
    release: () => releaseBadge(badge, input, facts, diagnostics),
    workflow: () => workflowBadge(badge, input, facts, diagnostics),
  };
  return variants[badge.kind]?.();
}

export function renderBadges(
  input: ProjectInput,
  facts: Facts,
  diagnostics: Diagnostic[] = [],
): RenderedBadge[] {
  return [...(input.identity.badges ?? [])]
    .sort((a, b) => BADGE_ORDER[a.kind] - BADGE_ORDER[b.kind])
    .flatMap((badge) => {
      const rendered = renderBadge(badge, input, facts, diagnostics);
      return rendered ? [rendered] : [];
    })
    .map(({ src, href, alt }) => ({
      src: escapeAttribute(src),
      href: escapeAttribute(href),
      alt: escapeAttribute(alt),
    }));
}
