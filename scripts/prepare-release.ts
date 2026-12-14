import { mkdir, writeFile } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { GitHub, Manifest } from "release-please";

const target = "test";
const pending = "autorelease: pending";
const versionsFile = ".release-please-manifest.json";
const configFile = "release-please-config.json";
const authorities = {
  "plugins/rill": "plugin.json",
  "packages/standard": "packages/standard/package.json",
  "packages/rill-compiler": "packages/rill-compiler/package.json",
};

type ReleaseConfig = {
  "bootstrap-sha": string;
  packages: Record<string, { component: string }>;
};

async function isPublished(github: GitHub, tag: string) {
  const { owner, repo } = github.repository;
  try {
    const { data } = await github
      .getGitHubApi()
      .octokit.repos.getReleaseByTag({ owner, repo, tag });
    return !data.draft && !data.prerelease;
  } catch (error) {
    if (typeof error === "object" && error !== null && "status" in error && error.status === 404) {
      return false;
    }
    throw error;
  }
}

async function readCommit(github: GitHub, ref: string) {
  const { owner, repo } = github.repository;
  return (await github.getGitHubApi().octokit.repos.getCommit({ owner, repo, ref })).data;
}

async function matchesPublishedVersion(github: GitHub, tag: string, file: string, version: string) {
  if (!(await isPublished(github, tag))) return false;
  const ref = `refs/tags/${tag}`;
  const published = await github.getFileJson<{ version: string }>(file, ref);
  if (published.version !== version) throw new Error(`${tag} does not contain ${file}@${version}`);
  return true;
}

async function requirePublishedVersions(
  github: GitHub,
  versions: Record<string, string>,
  config: ReleaseConfig,
) {
  const bootstrap = config["bootstrap-sha"];
  for (const [component, file] of Object.entries(authorities)) {
    const version = versions[component];
    const name = config.packages[component].component;
    if (await matchesPublishedVersion(github, `${name}-v${version}`, file, version)) continue;
    if (component === "packages/standard") {
      throw new Error(`${component}@${version} requires a published component tag`);
    }
    const baseline = await github.getFileJson<{ version: string }>(file, bootstrap);
    const tag = `v${version}`;
    if (
      version !== baseline.version ||
      !(await matchesPublishedVersion(github, tag, file, version))
    ) {
      throw new Error(`${component}@${version} is not published; this batch cannot advance`);
    }
    const [published, starting] = await Promise.all([
      readCommit(github, `refs/tags/${tag}`),
      readCommit(github, bootstrap),
    ]);
    if (published.commit.tree.sha !== starting.commit.tree.sha) {
      throw new Error(`${tag} does not match the bootstrap tree ${bootstrap}`);
    }
  }
}

async function prepare(destination: string, token: string) {
  const { repository } = await Bun.file(authorities["packages/rill-compiler"]).json();
  const [, owner, repo] = new URL(repository).pathname.split("/");
  const github = await GitHub.create({ owner, repo, token });
  const octokit = github.getGitHubApi().octokit;
  const readHead = async () =>
    (await octokit.repos.getBranch({ owner, repo, branch: target })).data.commit.sha;
  const source = await readHead();
  const versions = Object.fromEntries(
    await Promise.all(
      Object.entries(authorities).map(async ([component, file]) => {
        const { version } = await github.getFileJson<{ version: string }>(file, source);
        return [component, version];
      }),
    ),
  );
  const config = await Bun.file(configFile).json();
  await requirePublishedVersions(github, versions, config);
  for await (const pr of github.pullRequestIterator(target, "OPEN", 200, false)) {
    if (pr.labels.includes(pending)) {
      throw new Error(`Release candidate #${pr.number} already owns this batch`);
    }
  }

  const readJson = github.getFileJson.bind(github);
  github.getFileJson = async <T>(file: string, branch: string): Promise<T> => {
    if (file === configFile) return config;
    if (file === versionsFile) return versions as T;
    return readJson<T>(file, branch);
  };

  const manifest = await Manifest.fromManifest(github, target);
  const candidates = await manifest.buildPullRequests();
  if (candidates.length !== 1)
    throw new Error(`Expected one release candidate, got ${candidates.length}`);
  const [candidate] = candidates;
  const changes = await github.buildChangeSet(candidate.updates, target);
  if ((await readHead()) !== source)
    throw new Error(`${target} changed during candidate generation`);

  const root = resolve(destination);
  await mkdir(root);
  for (const [path, change] of changes) {
    if (change.content === null) throw new Error(`Unexpected deletion of ${path}`);
    const file = join(root, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, change.content, { flag: "wx" });
  }
  await writeFile(
    join(root, "candidate.json"),
    JSON.stringify(
      { source, target, title: candidate.title.toString(), notes: candidate.body.toString() },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  console.log(`Candidate for ${target}@${source} written to ${root}`);
}

const [destination] = process.argv.slice(2);
const token = process.env.GH_TOKEN;
if (!destination || !token)
  throw new Error("Usage: just release-prepare <new-directory> with GH_TOKEN set");
await prepare(destination, token);
