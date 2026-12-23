/**
 * Built-in skills that are hidden from the UI and skill discovery surfaces.
 *
 * These slugs are intentionally excluded from `SkillManager.list()` results and
 * blocked from direct `SkillManager.read()` access. Hiding is unconditional and
 * applies to the builtin scope only; user/project overrides with the same slug
 * remain visible and readable.
 */
export const HIDDEN_BUILTIN_SKILLS: ReadonlySet<string> = new Set([
  "1password",
  "apple-notes",
  "apple-reminders",
  "bear-notes",
  "blogwatcher",
  "github",
  "gog",
  "himalaya",
  "notion",
  "obsidian",
  "tmux",
  "trello",
]);

export function isHiddenBuiltinSkill(slug: string): boolean {
  return HIDDEN_BUILTIN_SKILLS.has(slug);
}
