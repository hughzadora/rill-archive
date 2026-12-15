import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { pluginRoot } from "../src/layout";

const read = (path: string) => readFileSync(path, "utf8");
const skillFile = (name: string) => `${pluginRoot}/skills/${name}/SKILL.md`;

test("the root Rill skill describes the workflow and its approval gates", () => {
  const skill = read(skillFile("rill"));
  for (const step of [
    "Classify the request",
    "Inspect before asking",
    "Brainstorm the intent",
    "Grill the design",
    "Resolve facts yourself",
    "Present the approaches",
    "Obtain explicit design approval",
    "Produce the Rill-native record",
    "Visual Companion",
    "Review and deliver",
  ])
    expect(skill).toContain(step);
  expect(skill).toContain("AskUserQuestion");
  expect(skill).toContain("Never use Markdown");
  expect(skill).toContain("结论/状态");
  expect(skill).toContain("Trivial bounded work does not trigger");
});

test("grilling and grill-me carry the Rill interaction profile", () => {
  for (const path of [skillFile("grilling"), skillFile("grill-me")]) {
    const skill = read(path);
    expect(skill).toContain("AskUserQuestion");
    expect(skill).toContain("No questionnaires");
    expect(skill).toContain("technical choices");
  }
  expect(read(skillFile("grilling"))).toContain("Facts are yours");
  expect(read(skillFile("grilling"))).not.toContain("❓ **Q1**");
});

test("brainstorming hands the approved design to a Rill-native plan", () => {
  const skill = read(skillFile("brainstorming"));
  expect(skill).not.toContain("superpowers:writing-plans");
  expect(skill).toContain("## Plan the Work");
  expect(skill).toContain("gh issue create");
  expect(skill).toContain("native Todo task");
});

test("no skill depends on the separately installed Superpowers plugin", () => {
  const skills = ["rill", "grilling", "grill-me", "brainstorming"].map(skillFile);
  for (const path of skills) expect(read(path)).not.toContain("superpowers:writing-plans");
  const register = read(`${pluginRoot}/skills/rill-heritage/references/register.json`);
  expect(register).not.toContain("closing handoff still names");
  expect(register).not.toContain(`Bundled verbatim as ${pluginRoot}/skills/grill-me`);
});
