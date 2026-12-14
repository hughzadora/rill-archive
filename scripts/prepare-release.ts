import { mkdir, writeFile } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { GitHub, Manifest } from "release-please";

const target = "test";
const pending = "autorelease: pending";
const versionsFile = ".release-please-manifest.json";
const configFile = "release-please-config.json";
const authorities = {
  "plugins/rill": "plugin.json",
  "packages/rill-compiler": "packages/rill-compiler/package.json",
};

async function prepare(destination: string, token: string) {
  const { repository } = await Bun.file(authorities["packages/rill-compiler"]).json();
  const [, owner, repo] = new URL(repository).pathname.split("/");
  const github = await GitHub.create({ owner, repo, token });
  const octokit = github.getGitHubApi().octokit;
  const readHead = async () =>
    (await octokit.repos.getBranch({ owner, repo, branch: target })).data.commit.sha;
  const source = await readHead();
  for (const state of ["OPEN", "MERGED"] as const) {
    for await (const pr of github.pullRequestIterator(target, state, 200)) {
      if (pr.labels.includes(pending))
        throw new Error(`Release candidate #${pr.number} already owns this batch`);
    }
  }

  const versions = Object.fromEntries(
    await Promise.all(
      Object.entries(authorities).map(async ([component, file]) => {
        const { version } = await github.getFileJson<{ version: string }>(file, source);
        return [component, version];
      }),
    ),
  );
  const config = await Bun.file(configFile).json();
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
