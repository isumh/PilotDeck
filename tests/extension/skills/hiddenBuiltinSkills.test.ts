import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { HIDDEN_BUILTIN_SKILLS, isHiddenBuiltinSkill } from "../../../src/extension/skills/hiddenBuiltinSkills.js";
import { SkillManager, SkillManagerError } from "../../../src/extension/skills/SkillManager.js";
import { PluginRuntime } from "../../../src/extension/plugins/runtime/PluginRuntime.js";

const HIDDEN = [
  "1password", "apple-notes", "apple-reminders", "bear-notes",
  "blogwatcher", "github", "gog", "himalaya", "notion", "obsidian",
  "tmux", "trello",
];

function writeSkill(root: string, slug: string) {
  const dir = join(root, slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), `---\nname: ${slug}\ndescription: Skill ${slug} used to verify hidden builtin filtering.\n---\n\n# ${slug}\n`);
}

test("hidden builtin skill list contains the 12 hidden skills", () => {
  assert.equal(HIDDEN_BUILTIN_SKILLS.size, HIDDEN.length);
  for (const slug of HIDDEN) assert.equal(isHiddenBuiltinSkill(slug), true, slug);
  assert.equal(isHiddenBuiltinSkill("pdf"), false);
  assert.equal(isHiddenBuiltinSkill("docx"), false);
});

test("SkillManager hides builtin skills in list() and read() while keeping user overrides", async () => {
  const root = mkdtempSync(join(tmpdir(), "eastyundesk-hidden-skills-"));
  try {
    const pilotHome = join(root, "pilot-home");
    const builtinRoot = join(root, "builtin");
    for (const slug of [...HIDDEN, "pdf"]) writeSkill(builtinRoot, slug);
    const manager = new SkillManager({ pilotHome, env: { EASTYUNDESK_DESKTOP: "1" }, builtinSkillsRoot: builtinRoot });

    const listed = await manager.list({ scope: "all", limit: 50 });
    assert.deepEqual(listed.builtin.map((skill) => skill.slug), ["pdf"]);
    for (const slug of HIDDEN) {
      assert.equal(listed.items.some((item) => item.slug === slug && item.scope === "builtin"), false, slug);
    }

    for (const slug of HIDDEN) {
      await assert.rejects(
        () => manager.read({ scope: "builtin", slug }),
        (error) => error instanceof SkillManagerError && error.code === "not_found",
        slug,
      );
    }
    const read = await manager.read({ scope: "builtin", slug: "pdf" });
    assert.equal(read.scope, "builtin");

    writeSkill(join(pilotHome, "skills"), "github");
    const withOverride = await manager.list({ scope: "all", limit: 50 });
    assert.equal(withOverride.builtin.some((skill) => skill.slug === "github"), false);
    assert.equal(withOverride.user.some((skill) => skill.slug === "github"), true);
    const overrideRead = await manager.read({ scope: "user", slug: "github" });
    assert.equal(overrideRead.scope, "user");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("PluginRuntime hides builtin skills from discovery and loadSkillPrompt", async () => {
  const root = mkdtempSync(join(tmpdir(), "eastyundesk-hidden-runtime-"));
  try {
    const pilotHome = join(root, "pilot-home");
    const builtinRoot = join(root, "builtin");
    writeSkill(builtinRoot, "pdf");
    writeSkill(builtinRoot, "github");
    const runtime = new PluginRuntime({ pilotHome, projectRoot: join(root, "project"), builtinSkillsRoot: builtinRoot });
    const loaded = await runtime.refresh();
    const names = loaded.map((plugin) => plugin.name).sort();
    assert.deepEqual(names, ["pdf"]);
    assert.deepEqual(runtime.getAllSkills().map((skill) => skill.name), ["pdf"]);
    assert.equal(await runtime.loadSkillPrompt("github"), undefined);
    assert.match((await runtime.loadSkillPrompt("pdf")) ?? "", /# pdf/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
