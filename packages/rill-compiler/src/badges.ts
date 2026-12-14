import { join } from "node:path";
import { localFile } from "./paths";
import type { ProjectInput } from "./types";

function linkedImage(href: string, src: string, alt: string): string {
  const escape = Bun.escapeHTML;
  return `<a href="${escape(href)}"><img src="${escape(src)}" alt="${escape(alt)}" /></a>`;
}

function shield(label: string, value: string): string {
  const text = value.replaceAll("-", "--").replaceAll("_", "__");
  return `https://img.shields.io/badge/${label}-${encodeURIComponent(text)}-blue`;
}

export function renderBadges(input: ProjectInput, version: string, root: string): string {
  const { badges, repository } = input;
  if (!badges) return "";
  const github = `https://github.com/${repository}`;
  const images = [];
  if (badges.version) {
    images.push(
      linkedImage(`${github}/releases`, shield("version", version), `Version ${version}`),
    );
  }
  if (badges.release) {
    images.push(
      linkedImage(
        `${github}/releases/latest`,
        `https://img.shields.io/github/v/release/${repository}`,
        "Latest GitHub release",
      ),
    );
  }
  if (badges.license) {
    const { path, spdx } = badges.license;
    localFile(root, path);
    images.push(linkedImage(`./${path}`, shield("license", spdx), `License ${spdx}`));
  }
  if (badges.workflow) {
    const workflow = badges.workflow;
    localFile(root, join(".github", "workflows", workflow));
    images.push(
      linkedImage(
        `${github}/actions/workflows/${workflow}`,
        `https://img.shields.io/github/actions/workflow/status/${repository}/${workflow}`,
        `${workflow} status`,
      ),
    );
  }
  return images.join(" ");
}
