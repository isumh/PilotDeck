/**
 * Hidden built-in skills for the EastYunDesk fork.
 *
 * These skills are still shipped on disk (so restoration is as simple as
 * removing a slug from this set), but they are filtered out of `list()`
 * and rejected by `read()` so they never appear in the UI or agent system
 * prompt.
 */
const HIDDEN_BUILTIN_SKILL_SLUGS = [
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
] as const;

export const HIDDEN_BUILTIN_SKILLS: ReadonlySet<string> = new Set(HIDDEN_BUILTIN_SKILL_SLUGS);

export function isHiddenBuiltinSkill(name: string): boolean {
  return HIDDEN_BUILTIN_SKILLS.has(name);
}
